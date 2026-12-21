def test_given_the_recorded_tickets_when_a_v1_client_repeats_a_call_then_the_answer_is_the_same(
    system, exchange
):
    answer = system.replay(exchange["request"])

    assert answer == exchange["response"]
