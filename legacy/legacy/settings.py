import os

import dj_database_url

from legacy.organisation_tokens import parse_organisation_tokens

# No fallback: Django refuses to use an empty key, so a deployment cannot run on a public one.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
DEBUG = os.environ.get("DJANGO_DEBUG") == "1"
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")

INSTALLED_APPS = ["rest_framework", "tickets"]
MIDDLEWARE = ["django.middleware.common.CommonMiddleware"]
ROOT_URLCONF = "legacy.urls"
WSGI_APPLICATION = "legacy.wsgi.application"

DATABASES = {
    "default": dj_database_url.config(
        env="DATABASE_URL",
        default="postgres://atelio:atelio@localhost:5433/app",
    )
}
DATABASES["default"]["TEST"] = {"NAME": "app_test"}

USE_TZ = True
TIME_ZONE = "UTC"

# Without a value, no token opens v1.
ORGANISATION_TOKENS = parse_organisation_tokens(os.environ.get("ORGANISATION_TOKENS", ""))

REST_FRAMEWORK = {
    # v1 authenticates organisations, not Django users: django.contrib.auth is not installed.
    "DEFAULT_AUTHENTICATION_CLASSES": ["tickets.authentication.OrganisationTokenAuthentication"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
