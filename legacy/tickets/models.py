from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models.functions import Now


class ClockTime(models.Func):
    """The time the row is written, where Now() gives the time its statement started."""

    function = "CLOCK_TIMESTAMP"
    arity = 0
    output_field = models.DateTimeField()


class Node(models.Model):
    class Level(models.TextChoices):
        ORGANISATION = "organisation"
        DIVISION = "division"
        SITE = "site"
        ZONE = "zone"
        LINE = "line"

    id = models.BigAutoField(primary_key=True)
    parent = models.ForeignKey("self", models.PROTECT, null=True, related_name="children")
    level = models.TextField(choices=Level)
    name = models.TextField()
    # The ids from the organisation down to this node, each followed by a slash: "1/2/14/".
    # A branch is every path that starts with its node's; its last slash keeps 1/20/ out of 1/2/'s.
    # The C collation lets the index of the unique constraint serve that prefix search.
    path = models.TextField(unique=True, db_collation="C")

    class Meta:
        db_table = "node"
        constraints = [
            models.CheckConstraint(
                name="node_level_is_known",
                condition=models.Q(
                    level__in=["organisation", "division", "site", "zone", "line"],
                ),
            ),
            models.CheckConstraint(
                name="node_without_parent_is_an_organisation",
                condition=models.Q(level="organisation", parent__isnull=True)
                | (~models.Q(level="organisation") & models.Q(parent__isnull=False)),
            ),
            # Without its last slash, a path would also select the branches it is a text prefix of.
            models.CheckConstraint(
                name="node_path_is_ids_each_followed_by_a_slash",
                condition=models.Q(path__regex=r"^([0-9]+/)+$"),
            ),
        ]

    def __str__(self):
        return self.name


class Ticket(models.Model):
    """A ticket, or its tombstone once `deleted_at` is set.

    Triggers (migration 0002) move `updated_at` on every update and turn a deletion into a
    tombstone, whichever application writes. Reload a ticket after saving it to read them.
    """

    class Category(models.TextChoices):
        SAFETY = "safety"
        QUALITY = "quality"
        COST = "cost"
        DELIVERY = "delivery"
        PEOPLE = "people"

    class State(models.TextChoices):
        REPORTED = "reported"
        TAKEN_ON = "taken_on"
        RESOLVED = "resolved"
        CLOSED = "closed"

    id = models.BigAutoField(primary_key=True)
    node = models.ForeignKey(Node, models.PROTECT, related_name="tickets")
    category = models.TextField(choices=Category)
    title = models.TextField()
    description = models.TextField(blank=True, db_default="")
    state = models.TextField(choices=State)
    reported_at = models.DateTimeField(db_default=Now())
    # The clock, as in the triggers: v2's sync relies on an update time never being earlier than the
    # transaction that writes it, as other sessions see it start (ADR 0005).
    updated_at = models.DateTimeField(db_default=ClockTime())
    deleted_at = models.DateTimeField(null=True)
    owner = models.ForeignKey("Member", models.PROTECT, null=True, related_name="owned_tickets")

    class Meta:
        db_table = "ticket"
        # The order of v2's sync, which reads on from a position in it (ADR 0005).
        indexes = [models.Index(fields=["updated_at", "id"], name="ticket_by_version")]
        constraints = [
            models.CheckConstraint(
                name="ticket_category_is_known",
                condition=models.Q(
                    category__in=["safety", "quality", "cost", "delivery", "people"],
                ),
            ),
            models.CheckConstraint(
                name="ticket_state_is_known",
                condition=models.Q(state__in=["reported", "taken_on", "resolved", "closed"]),
            ),
        ]

    def __str__(self):
        return self.title


class Member(models.Model):
    """A person of the shop floor, whose role gives their permissions and whose node their scope."""

    class Role(models.TextChoices):
        OPERATOR = "operator"
        TEAM_LEAD = "team_lead"

    id = models.BigAutoField(primary_key=True)
    node = models.ForeignKey(Node, models.PROTECT, related_name="members")
    name = models.TextField()
    role = models.TextField(choices=Role)

    class Meta:
        db_table = "member"
        constraints = [
            models.CheckConstraint(
                name="member_role_is_known",
                condition=models.Q(role__in=["operator", "team_lead"]),
            ),
        ]

    def __str__(self):
        return self.name


class Huddle(models.Model):
    """A huddle of a branch that ended, and the cursor of v2's sync it reached (ADR 0005)."""

    id = models.BigAutoField(primary_key=True)
    node = models.ForeignKey(Node, models.PROTECT, related_name="huddles")
    ran_by = models.ForeignKey(Member, models.PROTECT, related_name="huddles_run")
    ended_at = models.DateTimeField()
    cursor_updated_at = models.DateTimeField()
    cursor_ticket_id = models.BigIntegerField()

    class Meta:
        db_table = "huddle"
        indexes = [models.Index(fields=["node", "ended_at"], name="huddle_latest_of_a_branch")]

    def __str__(self):
        return f"{self.node} at {self.ended_at}"


class ReportIdempotencyKey(models.Model):
    """The key a report was sent to v2 with, so that sending it again creates no second ticket."""

    key = models.UUIDField(primary_key=True)
    report_hash = models.TextField()
    # Django checks foreign keys at the commit: v2 claims the key before it inserts the ticket.
    ticket = models.ForeignKey(Ticket, models.PROTECT, related_name="+")
    received_at = models.DateTimeField(db_default=Now())

    class Meta:
        db_table = "report_idempotency_key"
        indexes = [models.Index(fields=["received_at"], name="report_idempotency_key_by_age")]
        constraints = [
            models.CheckConstraint(
                name="report_idempotency_key_hash_is_a_sha_256",
                condition=models.Q(report_hash__regex=r"^[0-9a-f]{64}$"),
            ),
        ]

    def __str__(self):
        return str(self.key)


class ApiKey(models.Model):
    """The credential of one integration client of v2, which alone issues and reads it."""

    class Permission(models.TextChoices):
        TICKETS_READ = "tickets:read"

    id = models.BigAutoField(primary_key=True)
    integration_client = models.TextField()
    key_hash = models.TextField(unique=True)
    permissions = ArrayField(models.TextField(choices=Permission))
    scope_node = models.ForeignKey(Node, models.PROTECT, related_name="api_keys")
    issued_at = models.DateTimeField(db_default=Now())
    revoked_at = models.DateTimeField(null=True)

    class Meta:
        db_table = "api_key"
        constraints = [
            # The hexadecimal form of a SHA-256: a key in clear is refused.
            models.CheckConstraint(
                name="api_key_hash_is_a_sha_256",
                condition=models.Q(key_hash__regex=r"^[0-9a-f]{64}$"),
            ),
            models.CheckConstraint(
                name="api_key_permissions_are_known",
                condition=models.Q(permissions__contained_by=["tickets:read"]),
            ),
        ]

    def __str__(self):
        return self.integration_client
