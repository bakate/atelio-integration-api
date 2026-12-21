import pytest

from legacy.organisation_tokens import parse_organisation_tokens


@pytest.mark.parametrize("text", ["1=", "1", "=token"])
def test_given_an_incomplete_organisation_token_when_v1_starts_then_it_refuses_to(text):
    with pytest.raises(ValueError):
        parse_organisation_tokens(text)
