import json
from pathlib import Path

import pytest
from rest_framework.test import APIClient

from legacy.organisation_tokens import parse_organisation_tokens
from tickets.models import Node, Ticket

CONTRACT = json.loads(Path(__file__).with_name("v1-tickets.json").read_text())


class SystemUnderTest:
    """v1 over the nodes and tickets the contract was recorded with."""

    def __init__(self):
        Node.objects.bulk_create(Node(**node) for node in CONTRACT["given"]["nodes"])
        Ticket.objects.bulk_create(Ticket(**ticket) for ticket in CONTRACT["given"]["tickets"])

    def replay(self, request):
        """Sends a recorded request, and returns the answer in the shape of a recorded one."""
        response = APIClient(headers=request["headers"]).generic(request["method"], request["path"])
        return {
            "status": response.status_code,
            "headers": {
                name: response.headers[name]
                for name in ("Content-Type", "WWW-Authenticate")
                if name in response.headers
            },
            "body": response.json(),
        }


@pytest.fixture
def system(db, settings):
    settings.ORGANISATION_TOKENS = parse_organisation_tokens(
        CONTRACT["given"]["organisation_tokens"]
    )
    return SystemUnderTest()


@pytest.fixture(params=CONTRACT["exchanges"], ids=lambda exchange: exchange["name"])
def exchange(request):
    return request.param
