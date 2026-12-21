from rest_framework import serializers

from tickets.models import Ticket


class TicketSerializer(serializers.ModelSerializer):
    """The shape v1 clients rely on: never rename, remove or retype a field."""

    class Meta:
        model = Ticket
        fields = ["id", "node_id", "category", "title", "state", "reported_at", "updated_at"]
