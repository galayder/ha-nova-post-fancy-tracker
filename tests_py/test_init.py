"""Entry setup: the parcels sensor, polling failures, and the bundled card."""

from datetime import timedelta

from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL
from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntryState
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from custom_components.nova_post_fancy_tracker.const import CARD_FILE, DOMAIN, FRONTEND_URL
from custom_components.nova_post_fancy_tracker.parcels import KYIV

from .conftest import ok, ok_result

KEY = "secret-key-123"
SENSOR = "sensor.nova_poshta_parcels"


def track(number, code="5", **extra):
    return {"Number": number, "StatusCode": code, "Status": "Прямує", "ScheduledDeliveryDate": "03-12-2026 18:00:00", **extra}


def account_with(nova_poshta, rows):
    """The fake account has these parcels on their way."""
    nova_poshta.on(
        "getIncomingDocumentsByPhone",
        lambda p: ok_result([{"Number": r["Number"]} for r in rows] if p["Page"] == "1" else []),
    )
    by_number = {r["Number"]: r for r in rows}
    nova_poshta.on("getStatusDocuments", lambda p: ok([by_number[d["DocumentNumber"]] for d in p["Documents"]]))


async def setup(hass, unique_id="r" * 36, title="Nova Poshta"):
    entry = MockConfigEntry(domain=DOMAIN, data={"api_key": KEY}, unique_id=unique_id, title=title)
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def tick(hass):
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(minutes=15, seconds=1))
    await hass.async_block_till_done()


async def test_sensor_lists_parcels(hass, nova_poshta):
    hour_ago = (dt_util.now().astimezone(KYIV) - timedelta(hours=1)).strftime("%d-%m-%Y %H:%M:%S")
    account_with(nova_poshta, [track("3", "9", RecipientDateTime=hour_ago), track("2"), track("1", "7")])
    await setup(hass)
    state = hass.states.get(SENSOR)
    assert state.state == "2"
    assert [p["Number"] for p in state.attributes["parcels"]] == ["1", "2", "3"]
    assert state.attributes["parcels"][2]["Delivered"] is True


async def test_empty_account(hass, nova_poshta):
    await setup(hass)
    state = hass.states.get(SENSOR)
    assert state.state == "0"
    assert state.attributes["parcels"] == []


async def test_new_parcel_appears_on_the_next_poll(hass, nova_poshta):
    await setup(hass)
    account_with(nova_poshta, [track("1")])
    await tick(hass)
    assert hass.states.get(SENSOR).state == "1"
    # The account itself is only looked up once.
    assert len(nova_poshta.calls("getCounterparties")) == 1


async def test_unreachable_makes_sensor_unavailable(hass, nova_poshta):
    account_with(nova_poshta, [track("1")])
    await setup(hass)
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {"success": False, "errors": ["Service unavailable"]})
    await tick(hass)
    assert hass.states.get(SENSOR).state == "unavailable"
    account_with(nova_poshta, [track("1")])
    await tick(hass)
    assert hass.states.get(SENSOR).state == "1"


async def test_revoked_key_starts_reauth(hass, nova_poshta):
    account_with(nova_poshta, [track("1")])
    entry = await setup(hass)
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {"success": False, "errors": ["API key incorrect"]})
    await tick(hass)
    flows = hass.config_entries.flow.async_progress()
    assert [(f["context"]["source"], f["context"]["entry_id"]) for f in flows] == [(SOURCE_REAUTH, entry.entry_id)]
    assert hass.states.get(SENSOR).state == "unavailable"


async def test_wrong_key_at_startup_starts_reauth(hass, nova_poshta):
    nova_poshta.on("getCounterparties", lambda p: {"success": False, "errors": ["API key incorrect"]})
    entry = await setup(hass)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert [f["context"]["source"] for f in hass.config_entries.flow.async_progress()] == [SOURCE_REAUTH]


async def test_state_has_no_secrets(hass, nova_poshta):
    account_with(nova_poshta, [track("1", PhoneRecipient="380501234567", RecipientFullName="Olena Test")])
    await setup(hass)
    state = hass.states.get(SENSOR)
    dump = f"{state.state} {state.attributes} {state.name}"
    assert KEY not in dump and "501234567" not in dump and "Olena" not in dump


async def test_parcels_attribute_is_not_recorded(hass, nova_poshta):
    await setup(hass)
    entity = hass.data["sensor"].get_entity(SENSOR)
    assert "parcels" in entity._unrecorded_attributes


async def test_card_is_served(hass, hass_client, nova_poshta):
    await setup(hass)
    client = await hass_client()
    response = await client.get(f"{FRONTEND_URL}/{CARD_FILE}")
    assert response.status == 200
    assert "nova-poshta-card" in await response.text()
    for asset in ("rive.wasm", "rive_fallback.wasm", "nova-poshta-tracker.riv"):
        assert (await client.get(f"{FRONTEND_URL}/{asset}")).status == 200


async def test_card_module_registered_once(hass, nova_poshta):
    await setup(hass)
    await setup(hass, unique_id="other", title="Second")
    urls = [url for url in hass.data[DATA_EXTRA_MODULE_URL].urls if url.startswith(f"{FRONTEND_URL}/{CARD_FILE}")]
    assert urls == [f"{FRONTEND_URL}/{CARD_FILE}?v=0.4.0"]


async def test_two_accounts_get_two_sensors(hass, nova_poshta):
    await setup(hass, title="Olena")
    await setup(hass, unique_id="other", title="Taras")
    assert hass.states.get("sensor.olena_parcels") and hass.states.get("sensor.taras_parcels")


async def test_unload(hass, nova_poshta):
    entry = await setup(hass)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.NOT_LOADED
    assert hass.states.get(SENSOR).state == "unavailable"


async def test_parcel_without_tracking_details_is_listed(hass, nova_poshta):
    """The account lists a parcel but tracking returns nothing for it."""
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: ok_result([{"Number": "1"}] if p["Page"] == "1" else []))
    await setup(hass)
    state = hass.states.get(SENSOR)
    assert state.state == "1"
    assert [p["Number"] for p in state.attributes["parcels"]] == ["1"]


async def test_update_entity_service_fetches_now(hass, nova_poshta):
    """What the card's refresh button calls: a poll right away, even while unavailable."""
    from homeassistant.setup import async_setup_component

    await async_setup_component(hass, "homeassistant", {})
    await setup(hass)
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {"success": False, "errors": ["Service unavailable"]})
    await tick(hass)
    assert hass.states.get(SENSOR).state == "unavailable"

    account_with(nova_poshta, [track("1")])
    await hass.services.async_call("homeassistant", "update_entity", {"entity_id": [SENSOR]}, blocking=True)
    await hass.async_block_till_done()
    assert hass.states.get(SENSOR).state == "1"


async def test_generic_account_title_is_replaced_by_the_persons_name(hass, nova_poshta):
    """Entries created before accounts were named after their contact person."""
    nova_poshta.on("getCounterparties", lambda p: ok([{"Ref": "r" * 36, "Description": "Приватна особа"}]))
    nova_poshta.on(
        "getCounterpartyContactPersons",
        lambda p: ok([{"Phones": "380501234567", "FirstName": "Олена", "LastName": "Шевченко"}]),
    )
    entry = await setup(hass, title="Приватна особа")
    assert entry.title == "Олена Шевченко"


async def test_a_title_the_user_chose_is_kept(hass, nova_poshta):
    entry = await setup(hass, title="Mine")
    assert entry.title == "Mine"


# ---- Outgoing parcels --------------------------------------------------------


def sends(nova_poshta, rows):
    """The fake account sent these parcels (own waybills to someone else)."""
    own = [
        {"IntDocNumber": r["Number"], "RecipientsPhone": "380670000000", "DeletionMark": "0", "RecipientContactPerson": "Коваль Олена"}
        for r in rows
    ]
    nova_poshta.on("getDocumentList", lambda p: ok(own if p["Page"] == "1" else []))


async def test_sensor_lists_outgoing_separately(hass, nova_poshta):
    incoming, sent = [track("1")], [track("5"), track("4", "7")]
    account_with(nova_poshta, incoming)
    sends(nova_poshta, sent)
    by_number = {r["Number"]: r for r in incoming + sent}
    nova_poshta.on("getStatusDocuments", lambda p: ok([by_number[d["DocumentNumber"]] for d in p["Documents"]]))
    await setup(hass)
    state = hass.states.get(SENSOR)
    assert state.state == "1"  # only parcels on their way to the account are counted
    assert [p["Number"] for p in state.attributes["parcels"]] == ["1"]
    assert [(p["Number"], p["Recipient"]) for p in state.attributes["outgoing"]] == [("4", "Коваль Олена"), ("5", "Коваль Олена")]
    assert "Recipient" not in state.attributes["parcels"][0]
    # One tracking request covers both directions.
    assert len(nova_poshta.calls("getStatusDocuments")) == 1


async def test_empty_account_has_an_empty_outgoing_list(hass, nova_poshta):
    await setup(hass)
    assert hass.states.get(SENSOR).attributes["outgoing"] == []


async def test_outgoing_attribute_is_not_recorded(hass, nova_poshta):
    await setup(hass)
    entity = hass.data["sensor"].get_entity(SENSOR)
    assert "outgoing" in entity._unrecorded_attributes


async def test_outgoing_has_no_phones(hass, nova_poshta):
    sent = [track("5", PhoneRecipient="380670000000", PhoneSender="380501234567")]
    sends(nova_poshta, sent)
    nova_poshta.on("getStatusDocuments", lambda p: ok(sent))
    await setup(hass)
    state = hass.states.get(SENSOR)
    assert "670000000" not in str(state.attributes) and "501234567" not in str(state.attributes)
