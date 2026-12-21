from rest_framework.pagination import LimitOffsetPagination
from rest_framework.response import Response


class TicketPagination(LimitOffsetPagination):
    default_limit = 50
    max_limit = 200

    def get_paginated_response(self, data):
        next_offset = self.offset + self.limit
        return Response(
            {
                "count": self.count,
                "next_offset": next_offset if next_offset < self.count else None,
                "results": data,
            }
        )
