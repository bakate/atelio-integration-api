from copy import copy
from datetime import UTC, datetime

import pytest

from tickets.models import Node, Ticket

REPORTED_AT = datetime(2026, 9, 1, 8, 0, tzinfo=UTC)


class SystemUnderTest:
    """An organisation whose tickets a scenario reports, changes and deletes.

    Each method returns a ticket as the database holds it, and leaves the copy it is given as is.
    """

    def __init__(self):
        self._organisation = Node.objects.create(
            id=1, level="organisation", name="Organisation", path="1/"
        )

    def report_ticket(self, updated_at=REPORTED_AT):
        ticket = Ticket.objects.create(
            node=self._organisation,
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


@pytest.fixture
def system(db):
    return SystemUnderTest()
