from dataclasses import dataclass

import numpy as np

from voice_id.audio import duration_ms, energy_vad, voiced_ms, voiced_samples
from voice_id.constants import (
    DIARIZER_NAME,
    DIARIZER_VERSION,
    EMBED_DIMS,
    EMBED_MIN_MS,
    EMBEDDER_MODEL_ID,
    EMBEDDER_NAME,
    EMBEDDER_VERSION,
    FRAME_MS,
    MIN_EMBEDDING_CLEAN_MS,
    SAMPLES_PER_FRAME,
)
from voice_id.embedding_policy import EmbedWindows, embed_utterance
from voice_id.masks import (
    Segment,
    Span,
    active_frames,
    active_speakers,
    best_clips,
    clean_speakers,
    masks_to_segments,
    probs_to_masks,
    runs,
)
from voice_id.models import Models


@dataclass(frozen=True)
class SpeakerSummary:
    index: int
    speech_ms: int
    clean_speech_ms: int
    embedding: np.ndarray | None
    clips: list[Span]

    def to_wire(self) -> dict[str, object]:
        return {
            "index": self.index,
            "speechMs": self.speech_ms,
            "cleanSpeechMs": self.clean_speech_ms,
            "embedding": None if self.embedding is None else [float(value) for value in self.embedding],
            "embedder": EMBEDDER_MODEL_ID,
            "clips": [clip.to_wire() for clip in self.clips],
        }


@dataclass(frozen=True)
class DiarizationResult:
    duration_ms: int
    masks: np.ndarray
    segments: list[Segment]
    speakers: list[SpeakerSummary]

    def to_wire(self) -> dict[str, object]:
        return {
            "model": DIARIZER_NAME,
            "modelVersion": DIARIZER_VERSION,
            "durationMs": self.duration_ms,
            "frameMs": FRAME_MS,
            "segments": [segment.to_wire() for segment in self.segments],
            "speakers": [speaker.to_wire() for speaker in self.speakers],
        }


@dataclass(frozen=True)
class EmbedResult:
    embedding: np.ndarray
    speech_ms: int

    def to_wire(self) -> dict[str, object]:
        return {
            "model": EMBEDDER_NAME,
            "modelVersion": EMBEDDER_VERSION,
            "dims": EMBED_DIMS,
            "embedding": [float(value) for value in self.embedding],
            "speechMs": self.speech_ms,
        }


def frames_of(audio: np.ndarray, frame_count: int) -> np.ndarray:
    length = frame_count * SAMPLES_PER_FRAME
    padded = np.pad(audio[:length], (0, max(0, length - len(audio))))
    return padded.reshape(frame_count, SAMPLES_PER_FRAME)


def speaker_audio(audio: np.ndarray, clean: np.ndarray, speaker: int) -> np.ndarray:
    return frames_of(audio, len(clean))[clean == speaker].reshape(-1)


def summarize_speakers(masks: np.ndarray, audio: np.ndarray, embed_windows: EmbedWindows) -> list[SpeakerSummary]:
    clean = clean_speakers(masks)
    summaries = []
    for speaker in active_speakers(masks):
        clean_ms = int((clean == speaker).sum()) * FRAME_MS
        embedding = (
            embed_utterance(speaker_audio(audio, clean, speaker), embed_windows)
            if clean_ms >= MIN_EMBEDDING_CLEAN_MS
            else None
        )
        summaries.append(
            SpeakerSummary(
                index=speaker,
                speech_ms=active_frames(masks, speaker) * FRAME_MS,
                clean_speech_ms=clean_ms,
                embedding=embedding,
                clips=best_clips(runs(clean == speaker)),
            )
        )
    return summaries


def diarization_result(masks: np.ndarray, audio: np.ndarray, embed_windows: EmbedWindows) -> DiarizationResult:
    return DiarizationResult(
        duration_ms=duration_ms(audio),
        masks=masks,
        segments=masks_to_segments(masks),
        speakers=summarize_speakers(masks, audio, embed_windows),
    )


def embed_clip(samples: np.ndarray, embed_windows: EmbedWindows) -> EmbedResult:
    voiced = energy_vad(samples)
    speech_ms = voiced_ms(voiced)
    usable = voiced_samples(samples, voiced) if speech_ms >= EMBED_MIN_MS else samples
    return EmbedResult(embedding=embed_utterance(usable, embed_windows), speech_ms=speech_ms)


def diarize_offline(models: Models, audio: np.ndarray) -> DiarizationResult:
    masks = probs_to_masks(models.diarizer.offline(audio))
    return diarization_result(masks, audio, models.embedder.embed_windows)
