"""The setup dialog: paste a key, see the account's real parcels, confirm."""

import json
from pathlib import Path

from homeassistant.config_entries import SOURCE_USER
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.nova_post_fancy_tracker.const import DOMAIN, KEY_PAGE_URL

from .conftest import ok
from .test_init import account_with, sends, track

KEY = "secret-key-123"
REF = "r" * 36
TRANSLATIONS = Path(__file__).parents[1] / "custom_components" / DOMAIN / "translations"


async def start(hass):
    return await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})


async def submit(hass, result, data=None):
    result = await hass.config_entries.flow.async_configure(result["flow_id"], data or {})
    await hass.async_block_till_done()
    return result


async def test_first_step_links_to_the_key_page(hass, nova_poshta):
    result = await start(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    assert result["description_placeholders"] == {"key_url": KEY_PAGE_URL}
    assert nova_poshta.requests == []


async def test_happy_path(hass, nova_poshta):
    account_with(nova_poshta, [track("20450000000001"), track("20450000000002", "7"), track("20450000000003", "9")])
    result = await submit(hass, await start(hass), {"api_key": KEY})
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "confirm"
    placeholders = result["description_placeholders"]
    assert placeholders["count"] == "2"
    assert placeholders["parcels"] == "- 20450000000002: Прямує\n- 20450000000001: Прямує"

    result = await submit(hass, result)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Olena Test"
    assert result["data"] == {"api_key": KEY}
    assert result["result"].unique_id == REF
    assert hass.states.get("sensor.olena_test_parcels").state == "2"


async def test_empty_account_can_be_added(hass, nova_poshta):
    result = await submit(hass, await start(hass), {"api_key": KEY})
    assert result["step_id"] == "confirm"
    assert result["description_placeholders"] == {"count": "0", "parcels": ""}
    assert (await submit(hass, result))["type"] is FlowResultType.CREATE_ENTRY


async def test_account_without_a_name_gets_a_default_title(hass, nova_poshta):
    nova_poshta.on("getCounterparties", lambda p: ok([{"Ref": REF, "Description": ""}]))
    result = await submit(hass, await submit(hass, await start(hass), {"api_key": KEY}))
    assert result["title"] == "Nova Poshta"


async def test_key_is_trimmed(hass, nova_poshta):
    result = await submit(hass, await submit(hass, await start(hass), {"api_key": f"  {KEY} \n"}))
    assert result["data"] == {"api_key": KEY}
    assert nova_poshta.requests[0]["apiKey"] == KEY


async def test_invalid_key(hass, nova_poshta):
    good = nova_poshta.handlers["getCounterparties"]
    nova_poshta.on("getCounterparties", lambda p: {"success": False, "errors": ["API key incorrect"]})
    result = await submit(hass, await start(hass), {"api_key": "wrong"})
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    assert result["errors"] == {"base": "invalid_key"}

    nova_poshta.on("getCounterparties", good)
    assert (await submit(hass, result, {"api_key": KEY}))["step_id"] == "confirm"


async def test_cannot_connect(hass, nova_poshta):
    nova_poshta.on("getIncomingDocumentsByPhone", lambda p: {"success": False, "errors": ["Service unavailable"]})
    result = await submit(hass, await start(hass), {"api_key": KEY})
    assert result["step_id"] == "user" and result["errors"] == {"base": "cannot_connect"}


async def test_duplicate_account(hass, nova_poshta):
    MockConfigEntry(domain=DOMAIN, data={"api_key": "old"}, unique_id=REF).add_to_hass(hass)
    result = await submit(hass, await start(hass), {"api_key": KEY})
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "already_configured"


async def test_reauth_updates_key(hass, nova_poshta):
    entry = MockConfigEntry(domain=DOMAIN, data={"api_key": "old"}, unique_id=REF, title="Olena Test")
    entry.add_to_hass(hass)
    result = await entry.start_reauth_flow(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "reauth_confirm"
    assert result["description_placeholders"]["key_url"] == KEY_PAGE_URL

    result = await submit(hass, result, {"api_key": KEY})
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "reauth_successful"
    assert entry.data == {"api_key": KEY}


async def test_reauth_rejects_a_bad_key(hass, nova_poshta):
    entry = MockConfigEntry(domain=DOMAIN, data={"api_key": "old"}, unique_id=REF)
    entry.add_to_hass(hass)
    nova_poshta.on("getCounterparties", lambda p: {"success": False, "errors": ["API key incorrect"]})
    result = await submit(hass, await entry.start_reauth_flow(hass), {"api_key": "wrong"})
    assert result["step_id"] == "reauth_confirm" and result["errors"] == {"base": "invalid_key"}
    assert entry.data == {"api_key": "old"}


async def test_reauth_other_account(hass, nova_poshta):
    entry = MockConfigEntry(domain=DOMAIN, data={"api_key": "old"}, unique_id="someone-else")
    entry.add_to_hass(hass)
    result = await submit(hass, await entry.start_reauth_flow(hass), {"api_key": KEY})
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "wrong_account"
    assert entry.data == {"api_key": "old"}


def flatten(node, prefix=""):
    if isinstance(node, dict):
        return {key for name, child in node.items() for key in flatten(child, f"{prefix}{name}.")}
    return {prefix.rstrip(".")}


def test_translations_have_same_keys():
    en = json.loads((TRANSLATIONS / "en.json").read_text())
    uk = json.loads((TRANSLATIONS / "uk.json").read_text())
    assert flatten(en) == flatten(uk)
    for key in ("config.step.user.description", "config.step.confirm.description", "config.error.invalid_key",
                "config.error.cannot_connect", "config.abort.already_configured", "config.abort.reauth_successful",
                "config.abort.wrong_account", "entity.sensor.parcels.name"):
        assert key in flatten(en)


async def test_reauth_when_the_account_cannot_be_identified(hass, nova_poshta):
    """An empty answer about the account is a failure to connect, not 'a different account'."""
    entry = MockConfigEntry(domain=DOMAIN, data={"api_key": "old"}, unique_id=REF)
    entry.add_to_hass(hass)
    nova_poshta.on("getCounterparties", lambda p: ok([]))
    result = await submit(hass, await entry.start_reauth_flow(hass), {"api_key": KEY})
    assert result["step_id"] == "reauth_confirm" and result["errors"] == {"base": "cannot_connect"}


async def test_the_dialog_previews_only_parcels_coming_to_the_account(hass, nova_poshta):
    account_with(nova_poshta, [track("1")])
    sends(nova_poshta, [track("5"), track("6")])
    nova_poshta.on("getStatusDocuments", lambda p: ok([track(d["DocumentNumber"]) for d in p["Documents"]]))
    result = await submit(hass, await start(hass), {"api_key": KEY})
    assert result["description_placeholders"] == {"count": "1", "parcels": "- 1: Прямує"}
    # The dialog does not track what it does not show.
    assert [d["DocumentNumber"] for d in nova_poshta.calls("getStatusDocuments")[0]["methodProperties"]["Documents"]] == ["1"]
