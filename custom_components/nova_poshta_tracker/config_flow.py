"""The setup dialog: paste an API key, see the account's real parcels, confirm."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType
from homeassistant.util import dt as dt_util

from .api import Account, CannotConnect, InvalidApiKey, NovaPoshtaClient
from .const import CONF_API_KEY, DOMAIN, KEY_PAGE_URL
from .parcels import active_parcels

DEFAULT_TITLE = "Nova Poshta"
KEY_SCHEMA = vol.Schema(
    {vol.Required(CONF_API_KEY): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))}
)
KEY_PAGE = {"key_url": KEY_PAGE_URL}


class NovaPoshtaConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connect a Nova Poshta account by API key."""

    VERSION = 1

    def __init__(self) -> None:
        # What the `user` step found, shown and saved by the `confirm` step.
        self._api_key = ""
        self._account: Account | None = None
        self._parcels: list[dict] = []

    async def _async_check_key(self, api_key: str) -> str | None:
        """Read the account behind `api_key`; returns an error key, or None when it worked."""
        client = NovaPoshtaClient(async_get_clientsession(self.hass), api_key)
        try:
            account = await client.async_get_account()
            now = dt_util.now()
            # The dialog shows what is on its way to the account, not what it sent.
            numbers = (await client.async_get_numbers(now, account.phone)).incoming
            rows = await client.async_track(numbers)
        except InvalidApiKey:
            return "invalid_key"
        except CannotConnect:
            return "cannot_connect"
        self._api_key = api_key
        self._account = account
        self._parcels = active_parcels(rows, now, {}, numbers)
        return None

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Ask for the key, with a link to the page where it is created."""
        errors: dict[str, str] = {}
        if user_input is not None:
            error = await self._async_check_key(user_input[CONF_API_KEY].strip())
            if error is None:
                assert self._account
                await self.async_set_unique_id(self._account.ref)
                self._abort_if_unique_id_configured()
                return await self.async_step_confirm()
            errors["base"] = error
        return self.async_show_form(
            step_id="user", data_schema=KEY_SCHEMA, errors=errors, description_placeholders=KEY_PAGE
        )

    async def async_step_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Show the parcels that are on their way, then connect the account."""
        assert self._account
        if user_input is not None:
            return self.async_create_entry(
                title=self._account.name or DEFAULT_TITLE, data={CONF_API_KEY: self._api_key}
            )
        waiting = [parcel for parcel in self._parcels if not parcel["Delivered"]]
        return self.async_show_form(
            step_id="confirm",
            description_placeholders={
                "count": str(len(waiting)),
                "parcels": "\n".join(
                    f"- {parcel['Number']}: {parcel['Status']}".rstrip(": ") for parcel in waiting
                ),
            },
        )

    async def async_step_reauth(self, entry_data: dict[str, Any]) -> ConfigFlowResult:
        """The stored key stopped working."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Ask for a new key for the same account."""
        errors: dict[str, str] = {}
        if user_input is not None:
            error = await self._async_check_key(user_input[CONF_API_KEY].strip())
            if error is None:
                assert self._account
                await self.async_set_unique_id(self._account.ref)
                self._abort_if_unique_id_mismatch(reason="wrong_account")
                return self.async_update_reload_and_abort(
                    self._get_reauth_entry(), data_updates={CONF_API_KEY: self._api_key}
                )
            errors["base"] = error
        return self.async_show_form(
            step_id="reauth_confirm", data_schema=KEY_SCHEMA, errors=errors, description_placeholders=KEY_PAGE
        )
