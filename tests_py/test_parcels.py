"""Tracking rows → the parcel records the sensor exposes."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from custom_components.nova_post_fancy_tracker.parcels import active_parcels, to_parcel, waiting_count

KYIV = ZoneInfo("Europe/Kyiv")
NOW = datetime(2026, 12, 1, 12, 0, 0, tzinfo=KYIV)
KEYS = {"Number", "StatusCode", "Status", "WarehouseRecipient", "ScheduledDeliveryDate", "Sender", "Description", "Delivered"}


def row(number="20450000000001", code="5", **extra):
    """A tracking row as TrackingDocument.getStatusDocuments returns it."""
    return {
        "Number": number,
        "StatusCode": code,
        "Status": "Прямує до міста",
        "WarehouseRecipient": "Відділення №12",
        "ScheduledDeliveryDate": "03-12-2026 18:00:00",
        "CounterpartySenderDescription": "Rozetka",
        "CargoDescriptionString": "Навушники",
        "RecipientDateTime": "",
        "ActualDeliveryDate": "",
        **extra,
    }


def numbers(parcels):
    return [parcel["Number"] for parcel in parcels]


def test_maps_fields():
    assert to_parcel(row()) == {
        "Number": "20450000000001",
        "StatusCode": "5",
        "Status": "Прямує до міста",
        "WarehouseRecipient": "Відділення №12",
        "ScheduledDeliveryDate": "2026-12-03 18:00:00",
        "Sender": "Rozetka",
        "Description": "Навушники",
        "Delivered": False,
    }


def test_fallback_fields():
    parcel = to_parcel(
        {"Number": 204, "StatusCode": 7, "RecipientAddress": "вул. Тестова, 1", "SenderFullNameEW": " Іван "}
    )
    assert parcel["Number"] == "204" and parcel["StatusCode"] == "7"
    assert parcel["WarehouseRecipient"] == "вул. Тестова, 1" and parcel["Sender"] == "Іван"


def test_never_exposes_other_fields():
    parcel = to_parcel(row(PhoneRecipient="380501234567", PhoneSender="380670000000", DocumentCost="80", RecipientFullName="X"))
    assert set(parcel) == KEYS
    assert "380501234567" not in str(parcel)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("03-12-2026 18:00:00", "2026-12-03 18:00:00"),
        ("03.12.2026 18:00:00", "2026-12-03 18:00:00"),
        ("2026-12-03 18:00:00", "2026-12-03 18:00:00"),
        ("03-12-2026", "2026-12-03 00:00:00"),
        ("0001-01-01 00:00:00", ""),
        ("", ""),
        (None, ""),
        ("завтра", "завтра"),
    ],
)
def test_scheduled_date_is_normalised(raw, expected):
    assert to_parcel(row(ScheduledDeliveryDate=raw))["ScheduledDeliveryDate"] == expected


def test_unknown_shape_still_listed():
    odd = {"Number": "204", "Whatever": {"a": 1}, "StatusCode": None, "Status": ["x"], "WarehouseRecipient": {"b": 2}}
    parcel = to_parcel(odd)
    assert parcel["Number"] == "204" and parcel["StatusCode"] == "" and parcel["Status"] == ""
    assert parcel["WarehouseRecipient"] == "" and parcel["Delivered"] is False
    assert numbers(active_parcels([odd], NOW, {})) == ["204"]


@pytest.mark.parametrize("value", ["0001-01-01 00:00:00", "garbage", None, 12345, "", {"x": 1}])
def test_odd_delivery_times_do_not_raise(value):
    seen = {}
    assert numbers(active_parcels([row(code="9", RecipientDateTime=value)], NOW, seen)) == ["20450000000001"]
    assert seen == {"20450000000001": NOW}


@pytest.mark.parametrize("bad", [{"StatusCode": "5"}, {"Number": ""}, {"Number": None}, row(code="2"), row(code="3")])
def test_skips_numberless_deleted_and_not_found(bad):
    assert to_parcel(bad) is None
    assert active_parcels([bad], NOW, {}) == []


def test_delivered_kept_24h():
    fresh = row("1", "9", RecipientDateTime=(NOW - timedelta(hours=23)).strftime("%d-%m-%Y %H:%M:%S"))
    old = row("2", "9", RecipientDateTime=(NOW - timedelta(hours=25)).strftime("%d-%m-%Y %H:%M:%S"))
    parcels = active_parcels([fresh, old], NOW, {})
    assert numbers(parcels) == ["1"] and parcels[0]["Delivered"] is True


def test_delivery_time_falls_back_to_actual_delivery_date():
    old = row("2", "9", ActualDeliveryDate=(NOW - timedelta(hours=25)).strftime("%Y-%m-%d %H:%M:%S"))
    assert active_parcels([old], NOW, {}) == []


def test_delivered_without_time_uses_first_seen():
    seen = {}
    delivered = row("1", "9")
    assert numbers(active_parcels([delivered], NOW, seen)) == ["1"]
    assert numbers(active_parcels([delivered], NOW + timedelta(hours=23), seen)) == ["1"]
    assert active_parcels([delivered], NOW + timedelta(hours=25), seen) == []


def test_first_seen_forgets_parcels_that_left_the_list():
    seen = {}
    active_parcels([row("1", "9")], NOW, seen)
    active_parcels([], NOW, seen)
    assert seen == {}


def test_sort_order():
    rows = [
        row("5", "9", RecipientDateTime=(NOW - timedelta(hours=1)).strftime("%d-%m-%Y %H:%M:%S")),
        row("4", "5", ScheduledDeliveryDate=""),
        row("3", "5", ScheduledDeliveryDate="04-12-2026 12:00:00"),
        row("2", "5", ScheduledDeliveryDate="02-12-2026 12:00:00"),
        row("1", "7", ScheduledDeliveryDate="05-12-2026 12:00:00"),
        row("0", "5", ScheduledDeliveryDate="02-12-2026 12:00:00"),
    ]
    assert numbers(active_parcels(rows, NOW, {})) == ["1", "0", "2", "3", "4", "5"]


def test_same_number_listed_once():
    assert numbers(active_parcels([row("1"), row("1")], NOW, {})) == ["1"]


def test_waiting_count():
    parcels = active_parcels([row("1"), row("2", "7"), row("3", "9")], NOW, {})
    assert len(parcels) == 3 and waiting_count(parcels) == 2


def test_listed_number_without_a_tracking_row_is_still_shown():
    """The account lists it, tracking says nothing (or renames its fields): show it as an issue."""
    rows = [row("1"), {"DocumentNumber": "2", "StatusCode": "5"}]
    parcels = active_parcels(rows, NOW, {}, numbers=["1", "2", "3"])
    assert numbers(parcels) == ["1", "2", "3"]
    assert parcels[1] == {
        "Number": "2", "StatusCode": "", "Status": "", "WarehouseRecipient": "", "ScheduledDeliveryDate": "",
        "Sender": "", "Description": "", "Delivered": False,
    }


def test_listed_number_that_tracking_calls_gone_or_expired_stays_hidden():
    old = row("2", "9", RecipientDateTime=(NOW - timedelta(hours=25)).strftime("%d-%m-%Y %H:%M:%S"))
    assert active_parcels([row("1", "3"), old], NOW, {}, numbers=["1", "2"]) == []


@pytest.mark.parametrize(
    ("fields", "hint", "expected"),
    [
        ({"CounterpartySenderDescription": "Rozetka", "SenderFullNameEW": "Коваль Іван"}, "", "Rozetka"),
        ({"CounterpartySenderDescription": "Приватна особа", "SenderFullNameEW": "Коваль Іван Петрович"}, "", "Коваль Іван Петрович"),
        ({"CounterpartySenderDescription": "приватна особа ", "SenderFullNameEW": ""}, "Шевченко Олена", "Шевченко Олена"),
        ({"CounterpartySenderDescription": "Приватна особа", "SenderFullNameEW": "Коваль Іван"}, "Шевченко Олена", "Коваль Іван"),
        ({"CounterpartySenderDescription": "Приватна особа", "SenderFullNameEW": ""}, "", "Приватна особа"),
        ({"CounterpartySenderDescription": "", "SenderFullNameEW": ""}, "Шевченко Олена", "Шевченко Олена"),
    ],
)
def test_a_private_sender_is_shown_by_name(fields, hint, expected):
    assert to_parcel(row(**fields), hint)["Sender"] == expected


def test_sender_names_from_the_account_lists_reach_the_records():
    rows = [row("1", CounterpartySenderDescription="Приватна особа"), row("2")]
    parcels = active_parcels(rows, NOW, {}, numbers={"1": "Шевченко Олена", "2": "", "3": "Коваль Іван"})
    assert [(p["Number"], p["Sender"]) for p in parcels] == [("1", "Шевченко Олена"), ("2", "Rozetka"), ("3", "Коваль Іван")]


# ---- Outgoing parcels --------------------------------------------------------


def test_outgoing_record_names_the_recipient_and_nothing_else_new():
    parcel = to_parcel(
        row(CounterpartyRecipientDescription="ТОВ Вектор", PhoneRecipient="380501234567", RecipientFullNameEW="Коваль Олена"),
        outgoing=True,
    )
    assert set(parcel) == KEYS | {"Recipient"}
    assert parcel["Recipient"] == "ТОВ Вектор"
    assert "380501234567" not in str(parcel)


def test_incoming_record_has_no_recipient():
    assert "Recipient" not in to_parcel(row(CounterpartyRecipientDescription="ТОВ Вектор", RecipientFullNameEW="Коваль Олена"))


@pytest.mark.parametrize(
    ("fields", "hint", "expected"),
    [
        ({"CounterpartyRecipientDescription": "Приватна особа", "RecipientFullNameEW": "Коваль Олена"}, "", "Коваль Олена"),
        ({"CounterpartyRecipientDescription": "Приватна особа", "RecipientFullName": "Коваль Олена"}, "", "Коваль Олена"),
        ({"CounterpartyRecipientDescription": "", "RecipientFullNameEW": ""}, " Шевченко Іван ", "Шевченко Іван"),
        ({"CounterpartyRecipientDescription": "Приватна особа"}, "", "Приватна особа"),
        ({}, "", ""),
    ],
)
def test_a_private_recipient_is_shown_by_name(fields, hint, expected):
    assert to_parcel(row(**fields), hint, outgoing=True)["Recipient"] == expected


def test_outgoing_hint_is_the_recipient_not_the_sender():
    parcel = to_parcel(row(CounterpartySenderDescription="Приватна особа"), "Коваль Олена", outgoing=True)
    assert parcel["Recipient"] == "Коваль Олена" and parcel["Sender"] == "Приватна особа"


def test_delivered_outgoing_kept_24h():
    fresh = row("1", "9", RecipientDateTime=(NOW - timedelta(hours=23)).strftime("%d-%m-%Y %H:%M:%S"))
    old = row("2", "9", RecipientDateTime=(NOW - timedelta(hours=25)).strftime("%d-%m-%Y %H:%M:%S"))
    parcels = active_parcels([fresh, old], NOW, {}, numbers={"1": "", "2": ""}, outgoing=True)
    assert numbers(parcels) == ["1"] and parcels[0]["Delivered"] is True and "Recipient" in parcels[0]


def test_listed_outgoing_number_without_a_tracking_row_is_shown_with_its_recipient():
    parcels = active_parcels([], NOW, {}, numbers={"3": "Коваль Олена"}, outgoing=True)
    assert parcels == [{
        "Number": "3", "StatusCode": "", "Status": "", "WarehouseRecipient": "", "ScheduledDeliveryDate": "",
        "Sender": "", "Description": "", "Recipient": "Коваль Олена", "Delivered": False,
    }]
