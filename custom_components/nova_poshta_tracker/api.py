"""HTTP client for the Nova Poshta API (https://api.novaposhta.ua/v2.0/json/).

Three things are asked of it:

* who the key belongs to (a stable account id, a name, and the account's own
  phone, which is only used to recognise waybills addressed to the account);
* which parcels are on their way to the account and which it sent: tracking
  numbers, each with the other party's name when a list knows it;
* the tracking details of those numbers.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta
import re
from typing import Any

import aiohttp

from .const import API_URL, LOOKBACK_DAYS

_LOGGER = logging.getLogger(__name__)

TIMEOUT = aiohttp.ClientTimeout(total=20)
MAX_PAGES = 20
# The account's own waybills: the ones addressed to itself are incoming, the
# rest are what it sent. That list can be huge (a shop's key) and is
# rate-limited, so only its first pages are read, a little over a second apart.
OWN_WAYBILL_PAGES = 5
OWN_WAYBILL_PAUSE = 1.1
TRACK_BATCH = 100
# Some methods (getDocumentList) allow about one request a second and answer
# "To many requests" [sic] with "Try again after N seconds" when asked faster.
RATE_LIMIT_TRIES = 3
RATE_LIMIT_MAX_WAIT = 5
# How many trailing digits identify a phone, whatever prefix it is written with.
PHONE_DIGITS = 9
# What Nova Poshta calls every individual, as an account and as a sender.
PRIVATE_PERSON = "приватна особа"


def is_generic_name(name: str) -> bool:
    """True for the label all individuals share instead of a name."""
    return name.strip().lower() == PRIVATE_PERSON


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


@dataclass(frozen=True)
class Numbers:
    """The account's parcels by tracking number, each with the other party's name ("" when not known)."""

    # On their way to the account → the sender's name.
    incoming: dict[str, str] = field(default_factory=dict)
    # Sent by the account → the recipient's name. Never a number that is also incoming.
    outgoing: dict[str, str] = field(default_factory=dict)


def phone_tail(value: Any) -> str:
    """The last digits of a phone number, for comparing differently written ones."""
    return re.sub(r"\D", "", str(value or ""))[-PHONE_DIGITS:]


def _name(row: dict, *fields: str) -> str:
    """The first of `fields` that holds a name."""
    return next((name for field_ in fields if (name := str(row.get(field_) or "").strip())), "")


def _deleted(row: dict) -> bool:
    return row.get("DeletionMark") in (True, 1, "1", "true")


class NovaPoshtaClient:
    """Calls the Nova Poshta API with one account's key."""

    def __init__(self, session: aiohttp.ClientSession, api_key: str) -> None:
        self._session = session
        self._api_key = api_key
        self._cut_short_logged = False

    async def async_get_account(self) -> Account:
        """Identify the account the key belongs to."""
        senders = await self._call("Counterparty", "getCounterparties", {"CounterpartyProperty": "Sender", "Page": "1"})
        sender = next((row for row in senders if row.get("Ref")), None)
        if sender is None:
            # Without an id from Nova Poshta the account cannot be told apart from
            # another one (or recognised again when its key is replaced).
            raise CannotConnect("getCounterparties: the account could not be identified")
        contacts = await self._call(
            "Counterparty", "getCounterpartyContactPersons", {"Ref": sender["Ref"], "Page": "1"}
        )
        phone = next((tail for row in contacts if (tail := phone_tail(row.get("Phones")))), "")
        name = str(sender.get("Description") or "").strip()
        if is_generic_name(name) and contacts:
            # An individual: the person's own name is on the contact.
            person = " ".join(
                part for field in ("FirstName", "LastName") if (part := str(contacts[0].get(field) or "").strip())
            )
            name = person or name
        return Account(ref=str(sender["Ref"]), name=name, phone=phone)

    async def async_get_numbers(self, now: datetime, phone: str) -> Numbers:
        """Tracking numbers of the account's parcels: those coming to it and those it sent.

        Three lists are read: parcels others sent to the account's phone,
        parcels sent from its phone, and the waybills the account created
        itself. One of those addressed to `phone` is incoming, any other is
        outgoing; without `phone` they cannot be told apart and are not read.

        Each number maps to the other party's name when a list knows it (""
        when not): tracking only names an individual once the parcel is handed
        over. The by-phone lists do not name anyone.

        (getOutgoingDocumentsByPhone is not in Nova Poshta's public reference;
        it answered a real key on 2026-12-02 in the shape of its incoming twin.)
        """
        dates = {
            "DateTimeFrom": (now - timedelta(days=LOOKBACK_DAYS)).strftime("%d.%m.%Y"),
            "DateTimeTo": (now + timedelta(days=1)).strftime("%d.%m.%Y"),
        }
        incoming: dict[str, str] = {}
        outgoing: dict[str, str] = {}
        for row in await self._pages("getIncomingDocumentsByPhone", dates, "Number"):
            incoming[str(row["Number"])] = ""
        for row in await self._pages("getOutgoingDocumentsByPhone", dates, "Number"):
            outgoing[str(row["Number"])] = ""
        if phone:
            for row in await self._pages(
                "getDocumentList", dates, "IntDocNumber", max_pages=OWN_WAYBILL_PAGES, pause=OWN_WAYBILL_PAUSE
            ):
                number = str(row["IntDocNumber"])
                if phone_tail(row.get("RecipientsPhone")) == phone:
                    incoming.setdefault(number, _name(row, "SenderContactPerson"))
                else:
                    # The waybill knows who it is for; the by-phone list does not.
                    outgoing[number] = _name(row, "RecipientContactPerson", "RecipientDescription") or outgoing.get(number, "")
        # A parcel the account sent to itself is shown once, as incoming.
        return Numbers(incoming, {number: name for number, name in outgoing.items() if number not in incoming})

    async def async_track(self, numbers: Iterable[str]) -> list[dict]:
        """Tracking details (TrackingDocument rows) for the given numbers."""
        numbers = list(numbers)
        rows: list[dict] = []
        for start in range(0, len(numbers), TRACK_BATCH):
            documents = [{"DocumentNumber": number, "Phone": ""} for number in numbers[start : start + TRACK_BATCH]]
            rows += await self._call("TrackingDocument", "getStatusDocuments", {"Documents": documents})
        return rows

    async def _pages(
        self, method: str, dates: dict[str, str], number_field: str, max_pages: int | None = None, pause: float = 0
    ) -> list[dict]:
        """Every row of a paged InternetDocument list that has a number and isn't deleted.

        With `max_pages` the list is cut short after that many pages (logged
        once); without it, a list longer than MAX_PAGES is an error. `pause`
        seconds are waited between pages.
        """
        found: dict[str, dict] = {}
        for page in range(1, (max_pages or MAX_PAGES) + 1):
            if page > 1 and pause:
                await asyncio.sleep(pause)
            rows, total = await self._request("InternetDocument", method, {**dates, "Page": str(page)})
            fresh = {
                str(row[number_field]): row
                for row in rows
                if row.get(number_field) and str(row[number_field]) not in found
            }
            found.update(fresh)
            # Done on an empty page, when the API repeats itself, or (sparing a
            # rate-limited request) once everything it says it has was read.
            if not fresh or (total is not None and len(found) >= total):
                break
        else:
            if max_pages is None:
                raise CannotConnect(f"{method}: more than {MAX_PAGES} pages")
            if not self._cut_short_logged:
                self._cut_short_logged = True
                _LOGGER.warning(
                    "This account created more own waybills than are read (%s pages); "
                    "older ones are skipped",
                    max_pages,
                )
        return [row for row in found.values() if not _deleted(row)]

    async def _call(self, model: str, method: str, properties: dict[str, Any]) -> list[dict]:
        """One API call; returns its rows."""
        return (await self._request(model, method, properties))[0]

    async def _request(self, model: str, method: str, properties: dict[str, Any]) -> tuple[list[dict], int | None]:
        """One API call, waiting out the rate limit; returns its rows and the total the API reports."""
        for attempt in range(1, RATE_LIMIT_TRIES + 1):
            body = await self._post(model, method, properties)
            if body.get("success"):
                break
            errors = "; ".join(str(error) for error in body.get("errors") or [])
            if "api key" in errors.lower():
                raise InvalidApiKey(errors)
            if "many requests" in errors.lower() and attempt < RATE_LIMIT_TRIES:
                hint = re.search(r"after (\d+) second", str(body.get("info")))
                await asyncio.sleep(min(RATE_LIMIT_MAX_WAIT, max(1, int(hint.group(1)) if hint else 1)))
                continue
            raise CannotConnect(f"{method}: {errors or 'request failed'}")
        data = body.get("data") or []
        # The by-phone lists wrap their rows: data == [{"result": [...]}].
        if data and isinstance(data[0], dict) and "result" in data[0]:
            data = data[0]["result"] or []
        info = body.get("info")
        total = info.get("totalCount") if isinstance(info, dict) else None
        return [row for row in data if isinstance(row, dict)], total if isinstance(total, int) else None

    async def _post(self, model: str, method: str, properties: dict[str, Any]) -> dict:
        """Send one request; returns the decoded answer."""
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
        return body
