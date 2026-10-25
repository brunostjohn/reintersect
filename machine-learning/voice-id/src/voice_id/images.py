from typing import Final

import modal

from voice_id.constants import HF_HOME

PYTHON_VERSION: Final = "3.12"

SERVICE_PACKAGES: Final = (
    "numpy==2.5.3",
    "torch==2.14.1",
    "transformers==5.18.0",
    "huggingface-hub==2.1.1",
    "librosa==1.0.0",
    "onnxruntime-gpu[cuda,cudnn]==1.30.0",
    "kaldi-native-fbank==1.22.3",
    "fastapi==0.142.4",
    "httpx==0.28.1",
)

EVAL_PACKAGES: Final = (
    "pyannote.core==6.0.1",
    "pyannote.metrics==4.1",
    "websockets==17.2",
)

RUNTIME_ENV: Final = {
    "HF_HOME": HF_HOME,
    "HF_HUB_DISABLE_TELEMETRY": "1",
    "TOKENIZERS_PARALLELISM": "false",
}

base_image = (
    modal.Image.debian_slim(python_version=PYTHON_VERSION)
    .apt_install("ffmpeg")
    .uv_pip_install(*SERVICE_PACKAGES)
    .env(RUNTIME_ENV)
)

service_image = base_image.add_local_python_source("voice_id")

eval_image = base_image.uv_pip_install(*EVAL_PACKAGES).add_local_python_source("voice_id")
