"""The parcels sensor: one per connected account."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import NovaPoshtaConfigEntry, NovaPoshtaCoordinator
from .parcels import waiting_count


async def async_setup_entry(
    hass: HomeAssistant, entry: NovaPoshtaConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([NovaPoshtaParcelsSensor(entry.runtime_data)])


class NovaPoshtaParcelsSensor(CoordinatorEntity[NovaPoshtaCoordinator], SensorEntity):
    """How many parcels are on their way; the `parcels` attribute lists them.

    The list also holds parcels delivered within the last day (their
    `Delivered` is true); the state counts only those not delivered yet.

    The `outgoing` attribute lists the parcels the account sent, in the same
    shape plus `Recipient`. They are not counted in the state.
    """

    _attr_has_entity_name = True
    _attr_translation_key = "parcels"
    _attr_icon = "mdi:package-variant-closed"
    _attr_state_class = SensorStateClass.MEASUREMENT
    # The lists change shape all the time and are of no use in history.
    _unrecorded_attributes = frozenset({"parcels", "outgoing"})

    def __init__(self, coordinator: NovaPoshtaCoordinator) -> None:
        super().__init__(coordinator)
        entry = coordinator.config_entry
        self._attr_unique_id = entry.unique_id
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.unique_id or entry.entry_id)},
            name=entry.title,
            manufacturer="Nova Poshta",
            entry_type=DeviceEntryType.SERVICE,
        )

    @property
    def native_value(self) -> int:
        return waiting_count(self.coordinator.data.incoming)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"parcels": self.coordinator.data.incoming, "outgoing": self.coordinator.data.outgoing}
