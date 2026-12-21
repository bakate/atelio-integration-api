from copy import copy

import pytest

from tests.rows import REPORTED_AT, insert_node, insert_ticket
from tickets.models import Ticket


class SystemUnderTest:
    """An organisation whose tickets a scenario reports, changes and deletes.

    Each method returns a ticket as the database holds it, and leaves the copy it is given as is.
    """

    def __init__(self):
        self._organisation = insert_node(1, "organisation")

    def report_ticket(self, updated_at=REPORTED_AT):
        return self._reload(insert_ticket(self._organisation, updated_at=updated_at))

    def take_on(self, ticket):
        saved = copy(ticket)
        saved.state = "taken_on"
        saved.save()
        return self._reload(ticket)

    def take_on_in_bulk(self, ticket):
        Ticket.objects.filter(id=ticket.id).update(state="taken_on")
        return self._reload(ticket)

    def delete(self, ticket):
        copy(ticket).delete()
        return self._reload(ticket)

    def _reload(self, ticket):
        return Ticket.objects.get(id=ticket.id)


@pytest.fixture
def system(db):
    return SystemUnderTest()
