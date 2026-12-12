from django.urls import path

from webhooks.views import citation_webhook

urlpatterns = [
    path("webhooks/ai-citations", citation_webhook, name="ai-citations-webhook"),
    path("webhooks/ai-citations/", citation_webhook),
]
