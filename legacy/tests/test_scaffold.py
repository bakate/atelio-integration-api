def test_given_the_v1_api_when_an_integration_client_calls_an_unknown_path_then_it_answers_404(
    client,
):
    response = client.get("/unknown")

    assert response.status_code == 404
