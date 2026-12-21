def parse_organisation_tokens(text: str) -> dict[int, str]:
    """Reads "1=token,2=other": the id of each organisation's node, and its token.

    Raises on anything unsafe, so that a mistyped deployment fails when it starts: a request with
    an empty token would match an empty one, and a shared token would open the wrong organisation.
    """
    pairs = [_parse_pair(pair) for pair in text.split(",") if pair]
    tokens = dict(pairs)
    if len(tokens) < len(pairs) or len(set(tokens.values())) < len(pairs):
        raise ValueError("ORGANISATION_TOKENS: expected one token per organisation, each different")
    return tokens


def _parse_pair(pair: str) -> tuple[int, str]:
    organisation_id, _, token = pair.partition("=")
    if not token:
        raise ValueError("ORGANISATION_TOKENS: expected <organisation id>=<token>")
    return int(organisation_id), token
