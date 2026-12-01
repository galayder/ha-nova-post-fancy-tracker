"""HTTP client for the Nova Poshta API (https://api.novaposhta.ua/v2.0/json/).

Three things are asked of it:

* who the key belongs to (a stable account id, a name, and the account's own
  phone, which is only used to recognise waybills addressed to the account);
* which parcels are on their way to the account: tracking numbers only;
* the tracking details of those numbers.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha256
import re
from typing import Any

import aiohttp

from .const import API_URL, LOOKBACK_DAYS

TIMEOUT = aiohttp.ClientTimeout(total=20)
MAX_PAGES = 20
TRACK_BATCH = 100
# How many trailing digits identify a phone, whatever prefix it is written with.
PHONE_DIGITS = 9


class NovaPoshtaError(Exception):
    """Any failure talking to Nova Poshta."""


class CannotConnect(NovaPoshtaError):
    """Nova Poshta could not be reached or gave an unusable answer."""


class InvalidApiKey(NovaPoshtaError):
    """Nova Poshta rejected the API key."""


@dataclass(frozen=True)
class Account:
    """Who an API key belongs to."""

    ref: str
    name: str
    # Last digits of the account's phone; "" when unknown. Never stored or shown.
    phone: str


def phone_tail(value: Any) -> str:
    """The last digits of a phone number, for comparing differently written ones."""
    return re.sub(r"\D", "", str(value or ""))[-PHONE_DIGITS:]


def _deleted(row: dict) -> bool:
    return row.get("DeletionMark") in (True, 1, "1", "true")


class NovaPoshtaClient:
    """Calls the Nova Poshta API with one account's key."""

    def __init__(self, session: aiohttp.ClientSession, api_key: str) -> None:
        self._session = session
        self._api_key = api_key

    async def async_get_account(self) -> Account:
        """Identify the account the key belongs to."""
        senders = await self._call("Counterparty", "getCounterparties", {"CounterpartyProperty": "Sender", "Page": "1"})
        sender = next((row for row in senders if row.get("Ref")), None)
        if sender is None:
            # No counterparty to name the account by: derive an id from the key.
            return Account(ref=sha256(self._api_key.encode()).hexdigest()[:32], name="", phone="")
        contacts = await self._call(
            "Counterparty", "getCounterpartyContactPersons", {"Ref": sender["Ref"], "Page": "1"}
        )
        phone = next((tail for row in contacts if (tail := phone_tail(row.get("Phones")))), "")
        return Account(ref=str(sender["Ref"]), name=str(sender.get("Description") or "").strip(), phone=phone)

    async def async_get_numbers(self, now: datetime, phone: str) -> list[str]:
        """Tracking numbers of the parcels on their way to the account.

        Two lists are read: parcels others sent to the account's phone, and
        waybills the account created itself that are addressed to `phone`.
        """
        dates = {
            "DateTimeFrom": (now - timedelta(days=LOOKBACK_DAYS)).strftime("%d.%m.%Y"),
            "DateTimeTo": (now + timedelta(days=1)).strftime("%d.%m.%Y"),
        }
        numbers: dict[str, None] = {}
        for row in await self._pages("getIncomingDocumentsByPhone", dates, "Number"):
            numbers[str(row["Number"])] = None
        if phone:
            for row in await self._pages("getDocumentList", dates, "IntDocNumber"):
                if phone_tail(row.get("RecipientsPhone")) == phone:
                    numbers[str(row["IntDocNumber"])] = None
        return list(numbers)

    async def async_track(self, numbers: list[str]) -> list[dict]:
        """Tracking details (TrackingDocument rows) for the given numbers."""
        rows: list[dict] = []
        for start in range(0, len(numbers), TRACK_BATCH):
            documents = [{"DocumentNumber": number, "Phone": ""} for number in numbers[start : start + TRACK_BATCH]]
            rows += await self._call("TrackingDocument", "getStatusDocuments", {"Documents": documents})
        return rows

    async def _pages(self, method: str, dates: dict[str, str], number_field: str) -> list[dict]:
        """Every row of a paged InternetDocument list that has a number and isn't deleted."""
        found: dict[str, dict] = {}
        for page in range(1, MAX_PAGES + 1):
            rows = await self._call("InternetDocument", method, {**dates, "Page": str(page)})
            fresh = {
                str(row[number_field]): row
                for row in rows
                if row.get(number_field) and str(row[number_field]) not in found
            }
            if not fresh:
                # An empty page, or the API repeating itself: the list is read.
                break
            found.update(fresh)
        else:
            raise CannotConnect(f"{method}: more than {MAX_PAGES} pages")
        return [row for row in found.values() if not _deleted(row)]

    async def _call(self, model: str, method: str, properties: dict[str, Any]) -> list[dict]:
        """One API call; returns its rows."""
        payload = {
            "apiKey": self._api_key,
            "modelName": model,
            "calledMethod": method,
            "methodProperties": properties,
        }
        try:
            async with self._session.post(API_URL, json=payload, timeout=TIMEOUT) as response:
                response.raise_for_status()
                body = await response.json(content_type=None)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as err:
            # Only the error's type: its text may quote the request.
            raise CannotConnect(f"{method}: {type(err).__name__}") from None
        if not isinstance(body, dict):
            raise CannotConnect(f"{method}: unexpected answer")
        if not body.get("success"):
            errors = "; ".join(str(error) for error in body.get("errors") or [])
            if "api key" in errors.lower():
                raise InvalidApiKey(errors)
            raise CannotConnect(f"{method}: {errors or 'request failed'}")
        data = body.get("data") or []
        # The by-phone lists wrap their rows: data == [{"result": [...]}].
        if data and isinstance(data[0], dict) and "result" in data[0]:
            data = data[0]["result"] or []
        return [row for row in data if isinstance(row, dict)]
