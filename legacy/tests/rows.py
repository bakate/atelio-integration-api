"""The rows the suites start from. Each suite has its own system, in its own conftest.py."""

from datetime import UTC, datetime

from tickets.models import Node, Ticket

REPORTED_AT = datetime(2026, 9, 1, 8, 0, tzinfo=UTC)


def insert_node(node_id, level, parent=None):
    path = f"{parent.path if parent else ''}{node_id}/"
    return Node.objects.create(
        id=node_id, parent=parent, level=level, name=level.capitalize(), path=path
    )


def insert_ticket(node, title="Guard rail missing", updated_at=REPORTED_AT):
    return Ticket.objects.create(
        node=node,
        category="safety",
        title=title,
        state="reported",
        reported_at=REPORTED_AT,
        updated_at=updated_at,
    )
