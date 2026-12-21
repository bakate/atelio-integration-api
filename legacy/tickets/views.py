from rest_framework.generics import ListAPIView, RetrieveAPIView

from tickets.models import Ticket
from tickets.pagination import TicketPagination
from tickets.serializers import TicketSerializer


class VisibleTickets:
    """The tickets of every node of the organisation whose token the request carries.

    v1 never mentions a deleted ticket: its tombstone is for v2.
    """

    serializer_class = TicketSerializer

    def get_queryset(self):
        # An organisation is a root, so its path is its id. The slash keeps 10/ out of 1/.
        organisation_path = f"{self.request.auth}/"
        return Ticket.objects.filter(
            node__path__startswith=organisation_path,
            deleted_at=None,
        )


class TicketList(VisibleTickets, ListAPIView):
    pagination_class = TicketPagination

    def get_queryset(self):
        # Latest update first loses and duplicates tickets that change during a sync. Clients know
        # v1 this way: v2 fixes it. The id only settles ties, so that a page is the same each time.
        return super().get_queryset().order_by("-updated_at", "-id")


class TicketDetail(VisibleTickets, RetrieveAPIView):
    pass
