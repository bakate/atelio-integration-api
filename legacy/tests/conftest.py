from copy import copy
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest
from rest_framework.test import APIClient

from tickets.models import Node, Ticket

REPORTED_AT = datetime(2026, 9, 1, 8, 0, tzinfo=UTC)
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
    """An organisation whose tickets a scenario reports, changes, deletes and reads through v1.

    Each method that writes returns a ticket as the database holds it, and leaves the copy it is
    given as is. Each method that calls v1 returns what the client gets, or the refusal.
    """

    def __init__(self):
        self._organisation = self._add_node(1, "organisation")

    def add_site(self):
        division = self._add_node(2, "division", parent=self._organisation)
        return self._add_node(3, "site", parent=division)

    def add_other_organisation(self):
        # 10, because its path starts with the same digit as the path of organisation 1.
        return self._add_node(10, "organisation")

    def report_ticket(self, node=None, title="Guard rail missing", updated_at=REPORTED_AT):
        ticket = Ticket.objects.create(
            node=node or self._organisation,
            category="safety",
            title=title,
            state="reported",
            reported_at=REPORTED_AT,
            updated_at=updated_at,
        )
        return self.read(ticket)

    def take_on(self, ticket):
        saved = copy(ticket)
        saved.state = "taken_on"
        saved.save()
        return self.read(ticket)

    def take_on_in_bulk(self, ticket):
        Ticket.objects.filter(id=ticket.id).update(state="taken_on")
        return self.read(ticket)

    def delete(self, ticket):
        copy(ticket).delete()
        return self.read(ticket)

    def read(self, ticket):
        return Ticket.objects.get(id=ticket.id)

    def report_tickets(self, count):
        """Reports tickets one after the other, and returns them latest first."""
        reported = [
            self.report_ticket(
                title=f"Deviation {hour}", updated_at=REPORTED_AT + timedelta(hours=hour)
            )
            for hour in range(count)
        ]
        return reported[::-1]

    def list_tickets(self, credential="organisation token", **page):
        answer = self._call_v1("/v1/tickets", credential, page)
        if isinstance(answer, Refusal):
            return answer
        ticket_ids = [ticket["id"] for ticket in answer["results"]]
        return Page(ticket_ids, answer["count"], answer["next_offset"])

    def read_through_v1(self, ticket_id, credential="organisation token"):
        return self._call_v1(f"/v1/tickets/{ticket_id}", credential)

    def _call_v1(self, path, credential, query=None):
        authorization = CREDENTIALS[credential]
        headers = {} if authorization is None else {"Authorization": authorization}
        response = APIClient(headers=headers).get(path, query)
        return response.json() if response.status_code == 200 else REFUSALS[response.status_code]

    def _add_node(self, node_id, level, parent=None):
        path = f"{parent.path if parent else ''}{node_id}/"
        return Node.objects.create(
            id=node_id, parent=parent, level=level, name=level.capitalize(), path=path
        )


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
