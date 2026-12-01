"""Polls one Nova Poshta account for the parcels on their way to it."""

from __future__ import annotations

from datetime import datetime
import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .api import CannotConnect, InvalidApiKey, NovaPoshtaClient, is_generic_name
from .const import DOMAIN, SCAN_INTERVAL
from .parcels import active_parcels

_LOGGER = logging.getLogger(__name__)

type NovaPoshtaConfigEntry = ConfigEntry[NovaPoshtaCoordinator]


class NovaPoshtaCoordinator(DataUpdateCoordinator[list[dict]]):
    """Keeps the list of parcel records (see parcels.py) of one account."""

    config_entry: NovaPoshtaConfigEntry

    def __init__(self, hass: HomeAssistant, entry: NovaPoshtaConfigEntry, client: NovaPoshtaClient) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN} {entry.title}",
            update_interval=SCAN_INTERVAL,
        )
        self._client = client
        # The account's own phone, looked up once and kept in memory only.
        self._phone: str | None = None
        # Number → when a delivered parcel without a delivery time was first seen.
        self._first_seen_delivered: dict[str, datetime] = {}
        self._fields_logged = False

    async def _async_update_data(self) -> list[dict]:
        try:
            if self._phone is None:
                account = await self._client.async_get_account()
                self._phone = account.phone
                entry = self.config_entry
                if is_generic_name(entry.title) and account.name and not is_generic_name(account.name):
                    # Connected before accounts were named after their person.
                    self.hass.config_entries.async_update_entry(entry, title=account.name)
            now = dt_util.now()
            numbers = await self._client.async_get_numbers(now, self._phone)
            rows = await self._client.async_track(numbers)
        except InvalidApiKey as err:
            raise ConfigEntryAuthFailed("Nova Poshta rejected the API key") from err
        except CannotConnect as err:
            raise UpdateFailed(str(err)) from err
        if rows and not self._fields_logged:
            # Field names only (never values), to check the mapping in parcels.py.
            self._fields_logged = True
            _LOGGER.debug("Tracking row fields: %s", sorted({field for row in rows for field in row}))
        return active_parcels(rows, now, self._first_seen_delivered, numbers)
