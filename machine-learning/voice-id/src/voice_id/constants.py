from typing import Final

SAMPLE_RATE: Final = 16_000
BYTES_PER_SAMPLE: Final = 2
SAMPLES_PER_MS: Final = SAMPLE_RATE // 1000

PROB_FRAME_MS: Final = 10
FRAME_MS: Final = 80
PROBS_PER_FRAME: Final = FRAME_MS // PROB_FRAME_MS
SAMPLES_PER_FRAME: Final = FRAME_MS * SAMPLES_PER_MS
NUM_SPEAKERS: Final = 8
ACTIVITY_THRESHOLD: Final = 0.5

EMBED_DIMS: Final = 256
WINDOW_MS: Final = 2_000
HOP_MS: Final = 1_000
WINDOW_SAMPLES: Final = WINDOW_MS * SAMPLES_PER_MS
HOP_SAMPLES: Final = HOP_MS * SAMPLES_PER_MS
MIN_EMBEDDING_CLEAN_MS: Final = 3_000

EMBED_MIN_MS: Final = 500
EMBED_MAX_MS: Final = 30_000

CLIP_MIN_MS: Final = 3_000
CLIP_MAX_MS: Final = 10_000
MAX_CLIPS: Final = 5

STREAMING_MODE: Final = "low_latency"
MAX_STREAM_BACKLOG_MS: Final = 10_000

DIARIZER_REPO: Final = "nvidia/Nemotron-3-Diarization"
DIARIZER_REVISION: Final = "f667ed73aee57d40cc39428eb768b4fd87a0a29e"
DIARIZER_NAME: Final = "nemotron-3-diarization"
DIARIZER_VERSION: Final = DIARIZER_REVISION[:7]
DIARIZER_MODEL_ID: Final = f"{DIARIZER_NAME}@{DIARIZER_VERSION}"

EMBEDDER_REPO: Final = "Wespeaker/wespeaker-voxceleb-resnet34-LM"
EMBEDDER_REVISION: Final = "f0c48c298fd835726c27956a5d617bad7115627e"
EMBEDDER_FILENAME: Final = "voxceleb_resnet34_LM.onnx"
EMBEDDER_NAME: Final = "wespeaker-resnet34-lm"
EMBEDDER_VERSION: Final = EMBEDDER_REVISION[:7]
EMBEDDER_MODEL_ID: Final = f"{EMBEDDER_NAME}@{EMBEDDER_VERSION}"

MODELS_MOUNT: Final = "/models"
HF_HOME: Final = f"{MODELS_MOUNT}/hf"

SERVICE_APP_NAME: Final = "reintersect-voice"
SERVICE_SECRET_NAME: Final = "reintersect-voice"
MODELS_VOLUME_NAME: Final = "reintersect-voice-models"
EVAL_APP_NAME: Final = "reintersect-voice-eval"
EVAL_SECRET_NAME: Final = "reintersect-voice-eval"
EVAL_VOLUME_NAME: Final = "reintersect-voice-eval"
EVAL_MOUNT: Final = "/eval"
