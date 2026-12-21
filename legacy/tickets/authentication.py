import hmac

from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed


class OrganisationTokenAuthentication(BaseAuthentication):
    """Sets `request.auth` to the id of the organisation whose token the request carries.

    There is no user: a v1 client is a system, and its token opens the whole organisation.
    """

    def authenticate(self, request):
        scheme, _, token = get_authorization_header(request).partition(b" ")
        if scheme.lower() == b"token":
            for organisation_id, organisation_token in settings.ORGANISATION_TOKENS.items():
                if hmac.compare_digest(token, organisation_token.encode()):
                    return None, organisation_id
        raise AuthenticationFailed("Missing or invalid organisation token.")

    def authenticate_header(self, request):
        return "Token"
