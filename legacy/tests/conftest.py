from copy import copy
from datetime import UTC, datetime, timedelta

import pytest
from rest_framework.test import APIClient

from tickets.models import Node, Ticket

REPORTED_AT = datetime(2026, 9, 1, 8, 0, tzinfo=UTC)
ORGANISATION_TOKEN = "organisation-token"
OTHER_ORGANISATION_TOKEN = "other-organisation-token"


class SystemUnderTest:
    """An organisation whose tickets a scenario reports, changes, deletes and reads through v1.

    Each method that writes returns a ticket as the database holds it, and leaves the copy it is
    given as is. Each method that calls v1 returns its response.
    """

    def __init__(self):
        self._organisation = self._add_node(1, "organisation")

    def add_site(self):
        division = self._add_node(2, "division", parent=self._organisation)
        return self._add_node(3, "site", parent=division)

    def add_other_organisation(self):
        # 10, because its path starts with the same digit as the path of organisation 1.
        return self._add_node(10, "organisation")

    def report_ticket(self, node=None, updated_at=REPORTED_AT):
        ticket = Ticket.objects.create(
            node=node or self._organisation,
            category="safety",
            title="Guard rail missing",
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
            self.report_ticket(updated_at=REPORTED_AT + timedelta(hours=hour))
            for hour in range(count)
        ]
        return reported[::-1]

    def list_tickets(self, authorization=f"Token {ORGANISATION_TOKEN}", **page):
        return self._call_v1("/v1/tickets", authorization, page)

    def read_through_v1(self, ticket_id, authorization=f"Token {ORGANISATION_TOKEN}"):
        return self._call_v1(f"/v1/tickets/{ticket_id}", authorization)

    def _call_v1(self, path, authorization, query=None):
        headers = {} if authorization is None else {"Authorization": authorization}
        return APIClient(headers=headers).get(path, query)

    def _add_node(self, node_id, level, parent=None):
        path = f"{parent.path if parent else ''}{node_id}/"
        return Node.objects.create(
            id=node_id, parent=parent, level=level, name=level.capitalize(), path=path
        )


@pytest.fixture
def system(db, settings):
    settings.ORGANISATION_TOKENS = {1: ORGANISATION_TOKEN, 10: OTHER_ORGANISATION_TOKEN}
    return SystemUnderTest()
