UNKNOWN_TICKET_ID = 0


def test_given_five_tickets_when_a_client_lists_the_first_two_then_it_gets_the_latest_updated(
    system,
):
    latest, second_latest, *_ = system.report_tickets(5)

    page = system.list_tickets(offset=0, limit=2)

    assert page.ticket_ids == [latest.id, second_latest.id]
    assert page.count == 5
    assert page.next_offset == 2


def test_given_five_tickets_when_a_client_lists_the_last_page_then_no_offset_follows(system):
    *_, oldest = system.report_tickets(5)

    page = system.list_tickets(offset=4, limit=2)

    assert page.ticket_ids == [oldest.id]
    assert page.next_offset is None


def test_given_four_tickets_when_a_client_lists_the_last_two_then_no_offset_follows(system):
    system.report_tickets(4)

    page = system.list_tickets(offset=2, limit=2)

    assert page.next_offset is None


def test_given_many_tickets_when_a_client_gives_no_limit_then_it_gets_fifty(system):
    system.report_tickets(51)

    page = system.list_tickets()

    assert len(page.ticket_ids) == 50
    assert page.next_offset == 50


def test_given_many_tickets_when_a_client_asks_for_too_many_then_it_gets_two_hundred(system):
    system.report_tickets(201)

    page = system.list_tickets(limit=1000)

    assert len(page.ticket_ids) == 200
    assert page.next_offset == 200


def test_given_tickets_updated_at_the_same_time_when_a_client_lists_them_then_the_newest_is_first(
    system,
):
    first, second, third = (system.report_ticket() for _ in range(3))

    page = system.list_tickets()

    assert page.ticket_ids == [third.id, second.id, first.id]


def test_given_an_unread_ticket_updated_when_a_sync_continues_then_it_is_lost_and_one_duplicated(
    system,
):
    latest, last_read, unread, oldest = system.report_tickets(4)
    first_page = system.list_tickets(offset=0, limit=2)
    system.take_on(oldest)

    second_page = system.list_tickets(offset=first_page.next_offset, limit=2)

    assert first_page.ticket_ids == [latest.id, last_read.id]
    assert second_page.ticket_ids == [last_read.id, unread.id]


def test_given_a_deleted_ticket_when_a_client_lists_tickets_then_it_has_vanished(system):
    kept, deleted = system.report_tickets(2)
    system.delete(deleted)

    page = system.list_tickets()

    assert page.ticket_ids == [kept.id]
    assert page.count == 1


def test_given_a_ticket_when_a_client_reads_it_then_it_gets_that_ticket(system):
    _, ticket = system.report_tickets(2)

    answer = system.read_ticket(ticket.id)

    assert answer["id"] == ticket.id
    assert answer["title"] == ticket.title


def test_given_a_ticket_with_a_description_when_a_client_reads_it_then_v1_does_not_show_it(system):
    ticket = system.report_ticket_with_description()

    answer = system.read_ticket(ticket.id)

    assert answer["id"] == ticket.id
    assert "description" not in answer


def test_given_an_unknown_ticket_when_a_client_reads_it_then_it_is_not_found(system, not_found):
    answer = system.read_ticket(UNKNOWN_TICKET_ID)

    assert answer == not_found


def test_given_a_deleted_ticket_when_a_client_reads_it_then_it_is_not_found(system, not_found):
    deleted = system.report_ticket()
    system.delete(deleted)

    answer = system.read_ticket(deleted.id)

    assert answer == not_found


def test_given_no_valid_organisation_token_when_a_client_lists_tickets_then_it_is_refused(
    system, refused_credential, unauthenticated
):
    system.report_ticket()

    answer = system.list_tickets(credential=refused_credential)

    assert answer == unauthenticated


def test_given_no_valid_organisation_token_when_a_client_reads_a_ticket_then_it_is_refused(
    system, refused_credential, unauthenticated
):
    ticket = system.report_ticket()

    answer = system.read_ticket(ticket.id, credential=refused_credential)

    assert answer == unauthenticated


def test_given_tickets_across_the_hierarchy_when_a_client_lists_them_then_it_sees_every_node(
    system,
):
    of_organisation = system.report_ticket()
    of_site = system.report_ticket(node=system.add_site())

    page = system.list_tickets()

    assert page.ticket_ids == [of_site.id, of_organisation.id]


def test_given_another_organisation_when_a_client_lists_tickets_then_it_sees_only_its_own(system):
    own = system.report_ticket()
    system.report_ticket(node=system.add_other_organisation())

    page = system.list_tickets()

    assert page.ticket_ids == [own.id]


def test_given_two_organisations_when_the_other_one_lists_tickets_then_it_sees_only_its_own(
    system,
):
    system.report_ticket()
    of_the_other = system.report_ticket(node=system.add_other_organisation())

    page = system.list_tickets(credential="other organisation's token")

    assert page.ticket_ids == [of_the_other.id]


def test_given_a_ticket_of_another_organisation_when_a_client_reads_it_then_it_is_not_found(
    system, not_found
):
    ticket = system.report_ticket(node=system.add_other_organisation())

    answer = system.read_ticket(ticket.id)

    assert answer == not_found
