import pytest

UNKNOWN_TICKET_ID = 0

REFUSED_CREDENTIALS = pytest.mark.parametrize(
    "authorization",
    [
        pytest.param(None, id="no token"),
        pytest.param("Token unknown", id="unknown token"),
        pytest.param("Token inconnu-é", id="token outside ASCII"),
        pytest.param("Token", id="empty token"),
        pytest.param("Bearer organisation-token", id="another scheme"),
    ],
)


def test_given_five_tickets_when_a_client_lists_the_first_two_then_it_gets_the_latest_updated(
    system,
):
    latest, second_latest, *_ = system.report_tickets(5)

    page = system.list_tickets(offset=0, limit=2)

    assert ids_of(page) == [latest.id, second_latest.id]
    assert page.json()["count"] == 5
    assert page.json()["next_offset"] == 2


def test_given_five_tickets_when_a_client_lists_the_last_page_then_no_offset_follows(system):
    *_, oldest = system.report_tickets(5)

    page = system.list_tickets(offset=4, limit=2)

    assert ids_of(page) == [oldest.id]
    assert page.json()["next_offset"] is None


def test_given_many_tickets_when_a_client_gives_no_limit_then_it_gets_fifty(system):
    system.report_tickets(51)

    page = system.list_tickets()

    assert len(ids_of(page)) == 50
    assert page.json()["next_offset"] == 50


def test_given_many_tickets_when_a_client_asks_for_too_many_then_it_gets_two_hundred(system):
    system.report_tickets(201)

    page = system.list_tickets(limit=1000)

    assert len(ids_of(page)) == 200
    assert page.json()["next_offset"] == 200


def test_given_tickets_updated_at_the_same_time_when_a_client_lists_them_then_the_newest_is_first(
    system,
):
    first, second, third = (system.report_ticket() for _ in range(3))

    page = system.list_tickets()

    assert ids_of(page) == [third.id, second.id, first.id]


def test_given_a_sync_when_an_unread_ticket_is_updated_then_it_is_lost_and_another_duplicated(
    system,
):
    latest, last_read, unread, oldest = system.report_tickets(4)
    first_page = system.list_tickets(offset=0, limit=2)

    system.take_on(oldest)

    second_page = system.list_tickets(offset=first_page.json()["next_offset"], limit=2)
    assert ids_of(first_page) == [latest.id, last_read.id]
    assert ids_of(second_page) == [last_read.id, unread.id]


def test_given_a_deleted_ticket_when_a_client_lists_tickets_then_it_has_vanished(system):
    kept, deleted = system.report_tickets(2)
    system.delete(deleted)

    page = system.list_tickets()

    assert ids_of(page) == [kept.id]
    assert page.json()["count"] == 1


def test_given_a_ticket_when_a_client_reads_it_then_it_gets_that_ticket(system):
    _, ticket = system.report_tickets(2)

    response = system.read_through_v1(ticket.id)

    assert response.status_code == 200
    assert response.json()["id"] == ticket.id
    assert response.json()["title"] == "Guard rail missing"


def test_given_an_unknown_ticket_when_a_client_reads_it_then_it_is_not_found(system):
    response = system.read_through_v1(UNKNOWN_TICKET_ID)

    assert response.status_code == 404


def test_given_a_deleted_ticket_when_a_client_reads_it_then_it_is_not_found(system):
    deleted = system.delete(system.report_ticket())

    response = system.read_through_v1(deleted.id)

    assert response.status_code == 404


@REFUSED_CREDENTIALS
def test_given_no_valid_organisation_token_when_a_client_lists_tickets_then_it_is_refused(
    system, authorization
):
    system.report_ticket()

    response = system.list_tickets(authorization=authorization)

    assert response.status_code == 401


@REFUSED_CREDENTIALS
def test_given_no_valid_organisation_token_when_a_client_reads_a_ticket_then_it_is_refused(
    system, authorization
):
    ticket = system.report_ticket()

    response = system.read_through_v1(ticket.id, authorization=authorization)

    assert response.status_code == 401


def test_given_tickets_across_the_hierarchy_when_a_client_lists_them_then_it_sees_every_node(
    system,
):
    of_organisation = system.report_ticket()
    of_site = system.report_ticket(node=system.add_site())

    page = system.list_tickets()

    assert ids_of(page) == [of_site.id, of_organisation.id]


def test_given_another_organisation_when_a_client_lists_tickets_then_it_sees_only_its_own(system):
    own = system.report_ticket()
    system.report_ticket(node=system.add_other_organisation())

    page = system.list_tickets()

    assert ids_of(page) == [own.id]


def test_given_two_organisations_when_the_other_one_lists_tickets_then_it_sees_only_its_own(
    system,
):
    system.report_ticket()
    of_the_other = system.report_ticket(node=system.add_other_organisation())

    page = system.list_tickets(authorization="Token other-organisation-token")

    assert ids_of(page) == [of_the_other.id]


def test_given_a_ticket_of_another_organisation_when_a_client_reads_it_then_it_is_not_found(
    system,
):
    ticket = system.report_ticket(node=system.add_other_organisation())

    response = system.read_through_v1(ticket.id)

    assert response.status_code == 404


def ids_of(page):
    return [ticket["id"] for ticket in page.json()["results"]]
