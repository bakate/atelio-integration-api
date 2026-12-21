import pytest
from django.db import connection


def test_given_the_v1_api_when_an_integration_client_calls_an_unknown_path_then_it_answers_404(
    client,
):
    response = client.get("/unknown")

    assert response.status_code == 404


@pytest.mark.django_db
def test_given_a_test_run_when_it_queries_the_database_then_it_reads_app_test_and_not_app():
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database()")
        (database_name,) = cursor.fetchone()

    assert database_name == "app_test"
