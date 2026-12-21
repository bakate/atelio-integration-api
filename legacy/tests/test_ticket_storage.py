from datetime import UTC, datetime


def test_given_a_ticket_when_it_is_taken_on_then_its_update_time_moves(system):
    reported = system.report_ticket()

    taken_on = system.take_on(reported)

    assert taken_on.state == "taken_on"
    assert taken_on.updated_at > reported.updated_at


def test_given_a_ticket_when_it_is_taken_on_in_bulk_then_its_update_time_moves(system):
    reported = system.report_ticket()

    taken_on = system.take_on_in_bulk(reported)

    assert taken_on.updated_at > reported.updated_at


def test_given_a_ticket_version_ahead_of_the_clock_when_it_is_taken_on_then_the_new_one_is_later(
    system,
):
    reported = system.report_ticket(updated_at=datetime(2100, 1, 1, tzinfo=UTC))

    taken_on = system.take_on(reported)

    assert taken_on.updated_at > reported.updated_at


def test_given_a_ticket_when_it_is_deleted_then_a_tombstone_keeps_its_deletion_time(system):
    reported = system.report_ticket()

    tombstone = system.delete(reported)

    assert tombstone.deleted_at > reported.updated_at
    assert tombstone.updated_at == tombstone.deleted_at


def test_given_a_tombstone_when_its_ticket_is_deleted_again_then_it_does_not_change(system):
    tombstone = system.delete(system.report_ticket())

    deleted_again = system.delete(tombstone)

    assert deleted_again.deleted_at == tombstone.deleted_at
    assert deleted_again.updated_at == tombstone.updated_at


def test_given_a_ticket_deleted_meanwhile_when_a_stale_copy_is_saved_then_the_tombstone_remains(
    system,
):
    stale_copy = system.report_ticket()
    tombstone = system.delete(stale_copy)

    after_save = system.take_on(stale_copy)

    assert after_save.state == tombstone.state
    assert after_save.deleted_at == tombstone.deleted_at
    assert after_save.updated_at == tombstone.updated_at
