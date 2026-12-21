import pytest

from legacy.organisation_tokens import parse_organisation_tokens


@pytest.mark.parametrize("text", ["1=", "1", "=token"])
def test_given_an_incomplete_organisation_token_when_v1_reads_it_then_it_is_an_error(text):
    with pytest.raises(ValueError):
        parse_organisation_tokens(text)


def test_given_two_organisations_with_the_same_token_when_v1_reads_them_then_it_is_an_error():
    with pytest.raises(ValueError):
        parse_organisation_tokens("1=token,2=token")


def test_given_an_organisation_with_two_tokens_when_v1_reads_them_then_it_is_an_error():
    with pytest.raises(ValueError):
        parse_organisation_tokens("1=token,1=other")
