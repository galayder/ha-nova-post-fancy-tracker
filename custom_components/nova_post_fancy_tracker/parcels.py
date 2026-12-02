"""Tracking rows → the parcel records the sensor exposes.

A record has exactly these keys; nothing else from the API (phones, payment
data) leaves this module:

    Number, StatusCode, Status, WarehouseRecipient, ScheduledDeliveryDate,
    Sender, Description, Delivered

A parcel the account sent has one more, `Recipient`: the door has to say who
the parcel is going to. A parcel coming to the account never names its
recipient.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from .api import is_generic_name
from .const import DELIVERED_CODES, DELIVERED_KEEP, PICKUP_CODES

# Nova Poshta's times are Kyiv local time.
KYIV = ZoneInfo("Europe/Kyiv")

# Record key → tracking-row fields, the first non-empty one wins.
FIELDS: dict[str, tuple[str, ...]] = {
    "Number": ("Number",),
    "StatusCode": ("StatusCode",),
    "Status": ("Status",),
    "WarehouseRecipient": ("WarehouseRecipient", "RecipientAddress"),
    "ScheduledDeliveryDate": ("ScheduledDeliveryDate",),
    "Sender": ("CounterpartySenderDescription",),
    "Description": ("CargoDescriptionString",),
}
DELIVERY_TIME_FIELDS = ("RecipientDateTime", "ActualDeliveryDate")
# The person who sent it, when the sender is an individual.
SENDER_PERSON_FIELDS = ("SenderFullNameEW",)
# Who an outgoing parcel goes to: the company, and the person when it is an individual.
RECIPIENT_FIELDS = ("CounterpartyRecipientDescription",)
RECIPIENT_PERSON_FIELDS = ("RecipientFullNameEW", "RecipientFullName")

# 2: the waybill was deleted. 3: the number is not known.
GONE_CODES = frozenset({"2", "3"})

DATE_FORMATS = (
    "%d-%m-%Y %H:%M:%S",
    "%d.%m.%Y %H:%M:%S",
    "%Y-%m-%d %H:%M:%S",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%Y-%m-%d",
)


def _text(value: Any) -> str:
    """A field as text; "" for anything that is not a plain value."""
    if isinstance(value, bool) or value is None:
        return ""
    if isinstance(value, (str, int, float)):
        return str(value).strip()
    return ""


def _first(row: dict, fields: tuple[str, ...]) -> str:
    return next((text for field in fields if (text := _text(row.get(field)))), "")


def _parse(value: str) -> datetime | None:
    """A Nova Poshta date as Kyiv time; None when empty, unreadable or a placeholder."""
    for fmt in DATE_FORMATS:
        try:
            parsed = datetime.strptime(value, fmt)
        except ValueError:
            continue
        # "0001-01-01 00:00:00" stands for "no date".
        return parsed.replace(tzinfo=KYIV) if parsed.year >= 2000 else None
    return None


def _scheduled(value: str) -> str:
    """The expected date as "YYYY-MM-DD HH:MM:SS", so it sorts; unreadable text is kept."""
    if not value:
        return ""
    parsed = _parse(value)
    if parsed:
        return parsed.strftime("%Y-%m-%d %H:%M:%S")
    # A readable-looking placeholder date is dropped; other text is shown as is.
    return "" if value[:1].isdigit() else value


def _party(row: dict, fields: tuple[str, ...], person_fields: tuple[str, ...], hint: str) -> str:
    """The sender or the recipient by name.

    A company is shown by its name. An individual, whom Nova Poshta only calls
    "Приватна особа", is shown by the person's name: from the row once the
    parcel is handed over, before that from `hint` (the account's lists).
    """
    name = _first(row, fields)
    if name and not is_generic_name(name):
        return name
    return _first(row, person_fields) or hint.strip() or name


def to_parcel(row: dict, hint: str = "", outgoing: bool = False) -> dict | None:
    """One tracking row as a parcel record; None when there is no parcel to show.

    `hint` is the other party's name as the account's lists know it: the
    sender of a parcel coming to the account, the recipient of an `outgoing` one.
    """
    parcel: dict[str, Any] = {key: _first(row, fields) for key, fields in FIELDS.items()}
    if not parcel["Number"] or parcel["StatusCode"] in GONE_CODES:
        return None
    parcel["Sender"] = _party(row, FIELDS["Sender"], SENDER_PERSON_FIELDS, "" if outgoing else hint)
    if outgoing:
        parcel["Recipient"] = _party(row, RECIPIENT_FIELDS, RECIPIENT_PERSON_FIELDS, hint)
    parcel["ScheduledDeliveryDate"] = _scheduled(parcel["ScheduledDeliveryDate"])
    parcel["Delivered"] = parcel["StatusCode"] in DELIVERED_CODES
    return parcel


def _sort_key(parcel: dict) -> tuple:
    return (
        parcel["StatusCode"] not in PICKUP_CODES,
        parcel["Delivered"],
        parcel["ScheduledDeliveryDate"] or "9999",
        parcel["Number"],
    )


def active_parcels(
    rows: list[dict],
    now: datetime,
    first_seen_delivered: dict[str, datetime],
    numbers: dict[str, str] | list[str] | None = None,
    outgoing: bool = False,
) -> list[dict]:
    """The parcels to show, sorted: ready for pickup, then by expected date, delivered last.

    A delivered parcel stays for DELIVERED_KEEP after its delivery time. When
    the API gives no usable time, the moment it was first seen delivered is
    used; `first_seen_delivered` (number → time) carries that between calls.

    `numbers` are the parcels the account lists, optionally each with the
    other party's name (see to_parcel). One of them that tracking returned no
    row for is still shown, with empty details (the card draws it as an
    issue), instead of silently vanishing.

    `outgoing` says the parcels were sent by the account: the records name
    their recipient.
    """
    hints: dict[str, str] = numbers if isinstance(numbers, dict) else dict.fromkeys(numbers or [], "")
    parcels: dict[str, dict] = {}
    tracked: set[str] = set()
    for row in rows:
        tracked.add(_text(row.get("Number")))
        parcel = to_parcel(row, hints.get(_text(row.get("Number")), ""), outgoing)
        if parcel is None or parcel["Number"] in parcels:
            continue
        number = parcel["Number"]
        if parcel["Delivered"]:
            delivered_at = _parse(_first(row, DELIVERY_TIME_FIELDS)) or first_seen_delivered.setdefault(number, now)
            if now - delivered_at >= DELIVERED_KEEP:
                continue
        parcels[number] = parcel
    for number, hint in hints.items():
        if number and number not in tracked:
            parcels[number] = {**{key: "" for key in FIELDS}, "Number": number, "Delivered": False}
            parcels[number]["Recipient" if outgoing else "Sender"] = hint.strip()
    # Forget first-seen times of parcels the API no longer returns. One that is
    # still returned but expired keeps its time, so its 24 hours do not restart.
    for number in [n for n in first_seen_delivered if n not in tracked]:
        del first_seen_delivered[number]
    return sorted(parcels.values(), key=_sort_key)


def waiting_count(parcels: list[dict]) -> int:
    """How many of the listed parcels are not delivered yet."""
    return sum(1 for parcel in parcels if not parcel["Delivered"])
