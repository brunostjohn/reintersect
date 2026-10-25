import logging
import os
from typing import Final

import modal

from voice_id.constants import (
    MODELS_MOUNT,
    MODELS_VOLUME_NAME,
    SERVICE_APP_NAME,
    SERVICE_SECRET_NAME,
)
from voice_id.images import service_image

MAX_INPUTS: Final = 8
MAX_CONTAINERS: Final = 3
SCALEDOWN_WINDOW_S: Final = 600
SESSION_TIMEOUT_S: Final = 6 * 60 * 60
DOMAINS_BY_ENVIRONMENT: Final = {
    "prod": "voice.ml.reintersect.com",
    "staging": "voice.ml-staging.corp.reintersect.com",
}

app = modal.App(SERVICE_APP_NAME)
models_volume = modal.Volume.from_name(MODELS_VOLUME_NAME, create_if_missing=True)
service_domain = DOMAINS_BY_ENVIRONMENT.get(os.environ.get("MODAL_ENVIRONMENT", ""))


@app.cls(
    image=service_image,
    gpu="L4",
    max_containers=MAX_CONTAINERS,
    scaledown_window=SCALEDOWN_WINDOW_S,
    timeout=SESSION_TIMEOUT_S,
    volumes={MODELS_MOUNT: models_volume},
    secrets=[modal.Secret.from_name(SERVICE_SECRET_NAME)],
)
@modal.concurrent(max_inputs=MAX_INPUTS)
class VoiceService:
    @modal.enter()
    def load(self) -> None:
        from voice_id.models import load_models

        logging.basicConfig(level=logging.INFO)
        self.models = load_models()
        models_volume.commit()

    @modal.asgi_app(requires_proxy_auth=True, custom_domains=[service_domain] if service_domain else None)
    def web(self) -> object:
        from voice_id.api import create_app

        return create_app(self.models)
