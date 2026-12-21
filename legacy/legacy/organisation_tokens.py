def parse_organisation_tokens(text: str) -> dict[int, str]:
    """Reads "1=token,2=other": the id of each organisation's node, and its token.

    Anything incomplete raises, so that a mistyped deployment fails when it starts. An empty token
    above all: a request with an empty one would match it.
    """
    return dict(_parse_pair(pair) for pair in text.split(",") if pair)


def _parse_pair(pair: str) -> tuple[int, str]:
    organisation_id, _, token = pair.partition("=")
    if not token:
        raise ValueError("ORGANISATION_TOKENS: expected <organisation id>=<token>")
    return int(organisation_id), token
