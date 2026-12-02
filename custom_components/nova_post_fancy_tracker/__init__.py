"""Nova Post Fancy Tracker: parcels of a Nova Poshta account, with a dashboard card."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import NovaPoshtaClient
from .const import CONF_API_KEY
from .coordinator import NovaPoshtaConfigEntry, NovaPoshtaCoordinator
from .frontend import async_register_frontend

PLATFORMS = [Platform.SENSOR]


async def async_setup_entry(hass: HomeAssistant, entry: NovaPoshtaConfigEntry) -> bool:
    """Connect one Nova Poshta account."""
    await async_register_frontend(hass)
    client = NovaPoshtaClient(async_get_clientsession(hass), entry.data[CONF_API_KEY])
    coordinator = NovaPoshtaCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: NovaPoshtaConfigEntry) -> bool:
    """Disconnect the account."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
