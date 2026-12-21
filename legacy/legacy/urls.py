from django.urls import path

from tickets.views import TicketDetail, TicketList

urlpatterns = [
    path("v1/tickets", TicketList.as_view()),
    path("v1/tickets/<int:pk>", TicketDetail.as_view()),
]
