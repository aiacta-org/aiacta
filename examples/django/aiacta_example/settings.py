"""Minimal Django settings for the citation-webhook example."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Example only — override this with a real secret in production.
SECRET_KEY = "django-insecure-aiacta-example-only"
DEBUG = True
ALLOWED_HOSTS = ["*"]

INSTALLED_APPS = [
    "webhooks",
]

MIDDLEWARE = []

ROOT_URLCONF = "aiacta_example.urls"
WSGI_APPLICATION = "aiacta_example.wsgi.application"
TEMPLATES = []
DATABASES = {}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True

# HMAC secret issued by the AI provider's Publisher Portal.
AIACTA_WEBHOOK_SECRET = (
    os.environ.get("AIACTA_WEBHOOK_SECRET")
    or os.environ.get("WEBHOOK_SECRET", "")
)

# Acknowledge before processing (§3.5). Tests set this to False.
AIACTA_DEFER = True
