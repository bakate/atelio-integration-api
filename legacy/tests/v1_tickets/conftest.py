from dataclasses import dataclass
from datetime import timedelta

import pytest
from rest_framework.test import APIClient

from tests.rows import REPORTED_AT, insert_node, insert_ticket
from tickets.models import Ticket

ORGANISATION_TOKEN = "organisation-token"
OTHER_ORGANISATION_TOKEN = "other-organisation-token"

ACCEPTED_CREDENTIALS = {
    "organisation token": f"Token {ORGANISATION_TOKEN}",
    "other organisation's token": f"Token {OTHER_ORGANISATION_TOKEN}",
}
REFUSED_CREDENTIALS = {
    "no token": None,
    "unknown token": "Token unknown",
    "token outside ASCII": "Token inconnu-é",
    "empty token": "Token",
    "another scheme": f"Bearer {ORGANISATION_TOKEN}",
}
CREDENTIALS = ACCEPTED_CREDENTIALS | REFUSED_CREDENTIALS


@dataclass(frozen=True)
class Page:
    ticket_ids: list[int]
    count: int
    next_offset: int | None


@dataclass(frozen=True)
class Refusal:
    reason: str


UNAUTHENTICATED = Refusal("unauthenticated")
NOT_FOUND = Refusal("not found")
REFUSALS = {401: UNAUTHENTICATED, 404: NOT_FOUND}


class SystemUnderTest:
    """v1 as a client calls it, over an organisation whose tickets change.

    A call to v1 returns what the client gets, or the refusal.
    """

    def __init__(self):
        self._organisation = insert_node(1, "organisation")

    def add_site(self):
        division = insert_node(2, "division", parent=self._organisation)
        return insert_node(3, "site", parent=division)

    def add_other_organisation(self):
        # 10, because its path starts with the same digit as the path of organisation 1.
        return insert_node(10, "organisation")

    def report_ticket(self, node=None):
        return insert_ticket(node or self._organisation)

    def report_tickets(self, count):
        """Reports tickets one after the other, and returns them latest first."""
        reported = [
            insert_ticket(
                self._organisation,
                title=f"Deviation {hour}",
                updated_at=REPORTED_AT + timedelta(hours=hour),
            )
            for hour in range(count)
        ]
        return reported[::-1]

    def take_on(self, ticket):
        Ticket.objects.filter(id=ticket.id).update(state="taken_on")

    def delete(self, ticket):
        Ticket.objects.filter(id=ticket.id).delete()

    def list_tickets(self, credential="organisation token", **page):
        answer = self._call_v1("/v1/tickets", credential, page)
        if isinstance(answer, Refusal):
            return answer
        ticket_ids = [ticket["id"] for ticket in answer["results"]]
        return Page(ticket_ids, answer["count"], answer["next_offset"])

    def read_ticket(self, ticket_id, credential="organisation token"):
        return self._call_v1(f"/v1/tickets/{ticket_id}", credential)

    def _call_v1(self, path, credential, query=None):
        authorization = CREDENTIALS[credential]
        headers = {} if authorization is None else {"Authorization": authorization}
        response = APIClient(headers=headers).get(path, query)
        return response.json() if response.status_code == 200 else REFUSALS[response.status_code]


@pytest.fixture
def system(db, settings):
    settings.ORGANISATION_TOKENS = {1: ORGANISATION_TOKEN, 10: OTHER_ORGANISATION_TOKEN}
    return SystemUnderTest()


@pytest.fixture(params=REFUSED_CREDENTIALS)
def refused_credential(request):
    return request.param


@pytest.fixture
def unauthenticated():
    return UNAUTHENTICATED


@pytest.fixture
def not_found():
    return NOT_FOUND
