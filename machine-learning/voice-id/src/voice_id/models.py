import functools
import logging
from dataclasses import dataclass
from typing import Final

import numpy as np

from voice_id.audio import PCM16_SCALE
from voice_id.chunking import ChunkGeometry
from voice_id.constants import (
    DIARIZER_REPO,
    DIARIZER_REVISION,
    EMBED_DIMS,
    EMBEDDER_FILENAME,
    EMBEDDER_REPO,
    EMBEDDER_REVISION,
    NUM_SPEAKERS,
    SAMPLE_RATE,
    STREAMING_MODE,
    WINDOW_SAMPLES,
)
from voice_id.embedding_policy import normalize

logger = logging.getLogger(__name__)

FBANK_BINS: Final = 80
FBANK_FRAME_LENGTH_MS: Final = 25.0
FBANK_FRAME_SHIFT_MS: Final = 10.0
FBANK_FRAME_LENGTH_SAMPLES: Final = 400
FBANK_FRAME_SHIFT_SAMPLES: Final = 160
WINDOW_FRAMES: Final = 1 + (WINDOW_SAMPLES - FBANK_FRAME_LENGTH_SAMPLES) // FBANK_FRAME_SHIFT_SAMPLES
EMBED_BATCH: Final = 64


class Diarizer:
    def __init__(self) -> None:
        import torch
        from transformers import AutoModelForAudioFrameClassification, AutoProcessor

        self._torch = torch
        self.processor = AutoProcessor.from_pretrained(DIARIZER_REPO, revision=DIARIZER_REVISION)
        self.processor.set_streaming_mode(STREAMING_MODE)
        model = AutoModelForAudioFrameClassification.from_pretrained(
            DIARIZER_REPO, revision=DIARIZER_REVISION, dtype=torch.float32
        )
        self.model = model.to("cuda").eval()
        extractor = self.processor.feature_extractor
        self.geometry = ChunkGeometry(
            first_chunk_samples=self.processor.num_samples_first_audio_chunk,
            chunk_samples=self.processor.num_samples_per_audio_chunk,
            step_mel_frames=self.processor.num_mel_frames_per_step,
            hop_length=extractor.hop_length,
            n_fft=extractor.n_fft,
            latency_ms=self.processor.streaming_latency_ms,
        )

    def stream_chunk(
        self, audio: np.ndarray, *, first: bool, last: bool, cache: object | None
    ) -> tuple[np.ndarray, object | None]:
        inputs = self.processor(
            audio,
            sampling_rate=SAMPLE_RATE,
            is_streaming=True,
            is_first_audio_chunk=first,
            is_last_audio_chunk=last,
        )
        if inputs["input_features"].shape[1] == 0:
            return np.zeros((0, NUM_SPEAKERS), dtype=np.float32), cache
        inputs = inputs.to(self.model.device, dtype=self.model.dtype)
        with self._torch.inference_mode():
            outputs = self.model(**inputs, speaker_cache=cache)
        return self._probabilities(outputs.logits), outputs.speaker_cache

    def offline(self, audio: np.ndarray) -> np.ndarray:
        inputs = self.processor(audio, sampling_rate=SAMPLE_RATE)
        inputs = inputs.to(self.model.device, dtype=self.model.dtype)
        with self._torch.inference_mode():
            logits = self.model(**inputs).logits
        return self._probabilities(logits)

    def _probabilities(self, logits: object) -> np.ndarray:
        return logits[0].float().sigmoid().cpu().numpy()


def kaldi_fbank(samples: np.ndarray) -> np.ndarray:
    import kaldi_native_fbank as knf

    options = knf.FbankOptions()
    options.frame_opts.samp_freq = SAMPLE_RATE
    options.frame_opts.dither = 0.0
    options.frame_opts.window_type = "hamming"
    options.frame_opts.snip_edges = True
    options.frame_opts.frame_length_ms = FBANK_FRAME_LENGTH_MS
    options.frame_opts.frame_shift_ms = FBANK_FRAME_SHIFT_MS
    options.mel_opts.num_bins = FBANK_BINS
    fbank = knf.OnlineFbank(options)
    fbank.accept_waveform(SAMPLE_RATE, (samples * PCM16_SCALE).tolist())
    fbank.input_finished()
    features = np.stack([fbank.get_frame(index) for index in range(fbank.num_frames_ready)])
    return features - features.mean(axis=0, keepdims=True)


class Embedder:
    def __init__(self) -> None:
        import onnxruntime
        import torch
        from huggingface_hub import hf_hub_download

        logger.info("embedder torch cuda available %s", torch.cuda.is_available())
        onnxruntime.preload_dlls()
        path = hf_hub_download(EMBEDDER_REPO, EMBEDDER_FILENAME, revision=EMBEDDER_REVISION)
        self._session = onnxruntime.InferenceSession(path, providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
        model_input = self._session.get_inputs()[0]
        self._input_name = model_input.name
        self._output_name = self._session.get_outputs()[0].name
        batch_dim, frames_dim = model_input.shape[0], model_input.shape[1]
        if isinstance(frames_dim, int) and frames_dim != WINDOW_FRAMES:
            raise RuntimeError(f"Embedder expects {frames_dim} frames, windows have {WINDOW_FRAMES}")
        self._batch_size = batch_dim if isinstance(batch_dim, int) else EMBED_BATCH
        self.providers: list[str] = self._session.get_providers()
        logger.info("embedder providers %s", self.providers)

    def embed_windows(self, windows: np.ndarray) -> np.ndarray:
        if len(windows) == 0:
            return np.zeros((0, EMBED_DIMS), dtype=np.float32)
        features = np.stack([kaldi_fbank(window) for window in windows]).astype(np.float32)
        batches = [
            self._session.run([self._output_name], {self._input_name: features[start : start + self._batch_size]})[0]
            for start in range(0, len(features), self._batch_size)
        ]
        return normalize(np.concatenate(batches).reshape(len(windows), -1)).astype(np.float32)


@dataclass(frozen=True)
class Models:
    diarizer: Diarizer
    embedder: Embedder


@functools.cache
def load_models() -> Models:
    return Models(diarizer=Diarizer(), embedder=Embedder())
