"""Shared fixtures."""

import pytest


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Let Home Assistant load the integration from custom_components/."""
    return


class FakeNovaPoshta:
    """Answers Nova Poshta API calls by `calledMethod`; records every request."""

    def __init__(self, aioclient_mock):
        from pytest_homeassistant_custom_component.test_util.aiohttp import (
            AiohttpClientMockResponse,
        )

        from custom_components.nova_post_fancy_tracker.const import API_URL

        self.requests: list[dict] = []
        self.handlers: dict = {}

        async def respond(method, url, data):
            self.requests.append(data)
            body = self.handlers[data["calledMethod"]](data["methodProperties"])
            return AiohttpClientMockResponse(method, url, json=body)

        aioclient_mock.post(API_URL, side_effect=respond)

    def on(self, method: str, handler) -> None:
        """Answer `method` with handler(methodProperties) -> response body."""
        self.handlers[method] = handler

    def calls(self, method: str) -> list[dict]:
        return [r for r in self.requests if r["calledMethod"] == method]


def ok(rows: list) -> dict:
    """A successful plain response."""
    return {"success": True, "data": rows, "errors": []}


def ok_result(rows: list) -> dict:
    """A successful response in the by-phone envelope: data[0].result."""
    return {"success": True, "data": [{"result": rows}], "errors": []}


@pytest.fixture
def nova_poshta(aioclient_mock):
    """A fake Nova Poshta API with an empty account."""
    fake = FakeNovaPoshta(aioclient_mock)
    fake.on("getCounterparties", lambda p: ok([{"Ref": "r" * 36, "Description": "Olena Test"}]))
    fake.on("getCounterpartyContactPersons", lambda p: ok([{"Phones": "380501234567"}]))
    fake.on("getIncomingDocumentsByPhone", lambda p: ok_result([]))
    fake.on("getOutgoingDocumentsByPhone", lambda p: ok_result([]))
    fake.on("getDocumentList", lambda p: ok([]))
    fake.on("getStatusDocuments", lambda p: ok([]))
    return fake
