"""The Nova Poshta HTTP client."""

from datetime import datetime

import aiohttp
import pytest
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from custom_components.nova_poshta_tracker.api import (
    Account,
    CannotConnect,
    InvalidApiKey,
    NovaPoshtaClient,
)
from custom_components.nova_poshta_tracker.const import API_URL

from .conftest import ok, ok_result

KEY = "secret-key-123"
NOW = datetime(2026, 12, 1, 12, 0, 0)
PHONE = "501234567"


@pytest.fixture
async def client(hass, aioclient_mock):
    return NovaPoshtaClient(async_get_clientsession(hass), KEY)


async def test_account(client, nova_poshta):
    account = await client.async_get_account()
    assert account == Account(ref="r" * 36, name="Olena Test", phone=PHONE)
    request = nova_poshta.calls("getCounterparties")[0]
    assert request["apiKey"] == KEY
    assert request["modelName"] == "Counterparty"
    assert request["methodProperties"]["CounterpartyProperty"] == "Sender"
    assert nova_poshta.calls("getCounterpartyContactPersons")[0]["methodProperties"]["Ref"] == "r" * 36


async def test_account_without_counterparty_gets_a_stable_id(client, nova_poshta):
    nova_poshta.on("getCounterparties", lambda p: ok([]))
    account = await client.async_get_account()
    assert len(account.ref) == 32 and account.name == "" and account.phone == ""
    assert KEY not in account.ref
    assert (await client.async_get_account()).ref == account.ref


async def test_numbers_from_incoming_list(client, nova_poshta):
    pages = {"1": [{"Number": "20450000000001"}], "2": []}
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: ok_result(pages[p["Page"]]))
    assert await client.async_get_numbers(NOW, PHONE) == ["20450000000001"]
    request = nova_poshta.calls("getIncomingDocumentsByPhone")[0]
    assert request["modelName"] == "InternetDocument"
    assert request["methodProperties"] == {"DateTimeFrom": "02.10.2026", "DateTimeTo": "02.12.2026", "Page": "1"}


async def test_numbers_read_every_page(client, nova_poshta):
    pages = {
        "1": [{"Number": str(n)} for n in range(100)],
        "2": [{"Number": str(n)} for n in range(100, 103)],
        "3": [],
    }
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: ok_result(pages[p["Page"]]))
    assert len(await client.async_get_numbers(NOW, PHONE)) == 103
    assert len(nova_poshta.calls("getIncomingDocumentsByPhone")) == 3


async def test_numbers_include_own_waybills_addressed_to_the_account(client, nova_poshta):
    rows = [
        {"IntDocNumber": "20450000000002", "RecipientsPhone": "380501234567", "DeletionMark": "0"},
        {"IntDocNumber": "20450000000003", "RecipientsPhone": "380670000000", "DeletionMark": "0"},
        {"IntDocNumber": "20450000000004", "RecipientsPhone": "380501234567", "DeletionMark": "1"},
    ]
    nova_poshta.on("getDocumentList", lambda p: ok(rows if p["Page"] == "1" else []))
    assert await client.async_get_numbers(NOW, PHONE) == ["20450000000002"]


async def test_numbers_skip_own_waybills_when_phone_is_unknown(client, nova_poshta):
    rows = [{"IntDocNumber": "20450000000002", "RecipientsPhone": "", "DeletionMark": "0"}]
    nova_poshta.on("getDocumentList", lambda p: ok(rows if p["Page"] == "1" else []))
    assert await client.async_get_numbers(NOW, "") == []


async def test_numbers_are_deduplicated_and_deleted_rows_skipped(client, nova_poshta):
    incoming = [{"Number": "1"}, {"Number": "2", "DeletionMark": True}, {"Number": ""}, {"Other": 1}]
    own = [{"IntDocNumber": "1", "RecipientsPhone": "0501234567", "DeletionMark": "0"}]
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: ok_result(incoming if p["Page"] == "1" else []))
    nova_poshta.on("getDocumentList", lambda p: ok(own if p["Page"] == "1" else []))
    assert await client.async_get_numbers(NOW, PHONE) == ["1"]


async def test_numbers_stop_when_the_api_repeats_a_page(client, nova_poshta):
    nova_poshta.on("getDocumentList", lambda p: ok([{"IntDocNumber": "1", "RecipientsPhone": PHONE, "DeletionMark": "0"}]))
    assert await client.async_get_numbers(NOW, PHONE) == ["1"]
    assert len(nova_poshta.calls("getDocumentList")) == 2


@pytest.mark.parametrize("body", [ok_result([]), ok([]), {"success": True, "data": None}])
async def test_numbers_empty_account(client, nova_poshta, body):
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: body)
    assert await client.async_get_numbers(NOW, PHONE) == []


async def test_track_asks_in_batches_of_100(client, nova_poshta):
    nova_poshta.on(
        "getStatusDocuments",
        lambda p: ok([{"Number": d["DocumentNumber"], "StatusCode": "5"} for d in p["Documents"]]),
    )
    rows = await client.async_track([str(n) for n in range(150)])
    assert [r["Number"] for r in rows] == [str(n) for n in range(150)]
    calls = nova_poshta.calls("getStatusDocuments")
    assert [len(c["methodProperties"]["Documents"]) for c in calls] == [100, 50]
    assert calls[0]["modelName"] == "TrackingDocument"
    assert calls[0]["methodProperties"]["Documents"][0] == {"DocumentNumber": "0", "Phone": ""}


async def test_track_nothing_makes_no_request(client, nova_poshta):
    assert await client.async_track([]) == []
    assert nova_poshta.requests == []


async def test_wrong_key(client, nova_poshta):
    nova_poshta.on("getCounterparties", lambda p: {"success": False, "data": [], "errors": ["API key incorrect"]})
    with pytest.raises(InvalidApiKey) as err:
        await client.async_get_account()
    assert KEY not in str(err.value)


async def test_other_api_error(client, nova_poshta):
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {"success": False, "data": [], "errors": ["boom"]})
    with pytest.raises(CannotConnect) as err:
        await client.async_get_numbers(NOW, PHONE)
    assert not isinstance(err.value, InvalidApiKey) and KEY not in str(err.value)


@pytest.mark.parametrize(
    "kwargs",
    [{"exc": aiohttp.ClientError("down")}, {"exc": TimeoutError()}, {"status": 500, "text": "oops"}, {"text": "<html>"}],
)
async def test_transport_failures(hass, aioclient_mock, kwargs):
    aioclient_mock.post(API_URL, **kwargs)
    client = NovaPoshtaClient(async_get_clientsession(hass), KEY)
    with pytest.raises(CannotConnect) as err:
        await client.async_get_account()
    assert KEY not in str(err.value)


async def test_numbers_do_not_ask_past_the_total_count(client, nova_poshta):
    own = [{"IntDocNumber": "1", "RecipientsPhone": PHONE, "DeletionMark": "0"}]
    nova_poshta.on("getDocumentList", lambda p: {**ok(own), "info": {"totalCount": 1}})
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {**ok_result([]), "info": {"totalCount": 0}})
    assert await client.async_get_numbers(NOW, PHONE) == ["1"]
    assert len(nova_poshta.calls("getDocumentList")) == 1
    assert len(nova_poshta.calls("getIncomingDocumentsByPhone")) == 1


LIMITED = {"success": False, "data": [], "errors": ["To many requests"], "info": ["Try again after 2 seconds"]}


async def test_rate_limit_is_waited_out(client, nova_poshta, monkeypatch):
    waits = []

    async def fake_sleep(seconds):
        waits.append(seconds)

    monkeypatch.setattr("custom_components.nova_poshta_tracker.api.asyncio.sleep", fake_sleep)
    answers = [LIMITED, {**LIMITED, "info": ["Try again after 0 seconds"]}, ok([{"Number": "1", "StatusCode": "5"}])]
    nova_poshta.on("getStatusDocuments", lambda p: answers.pop(0))
    assert await client.async_track(["1"]) == [{"Number": "1", "StatusCode": "5"}]
    assert waits == [2, 1]


async def test_rate_limit_gives_up_after_three_tries(client, nova_poshta, monkeypatch):
    async def fake_sleep(seconds):
        pass

    monkeypatch.setattr("custom_components.nova_poshta_tracker.api.asyncio.sleep", fake_sleep)
    nova_poshta.on("getStatusDocuments", lambda p: LIMITED)
    with pytest.raises(CannotConnect):
        await client.async_track(["1"])
    assert len(nova_poshta.calls("getStatusDocuments")) == 3
