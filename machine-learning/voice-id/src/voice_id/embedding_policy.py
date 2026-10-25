from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Final, Literal, TypeAlias

import numpy as np

from voice_id.constants import EMBED_DIMS, HOP_SAMPLES, SAMPLES_PER_FRAME, SAMPLES_PER_MS, WINDOW_SAMPLES

EmbedWindows: TypeAlias = Callable[[np.ndarray], np.ndarray]
ScheduleName: TypeAlias = Literal["default", "fast"]


@dataclass(frozen=True)
class EmissionSchedule:
    first_ms: int
    phases: tuple[tuple[int, int], ...]
    final_step_ms: int

    def next_ms(self, previous_ms: int | None) -> int:
        if previous_ms is None:
            return self.first_ms
        step = next((step for below, step in self.phases if previous_ms < below), self.final_step_ms)
        return previous_ms + step

    def latest_ms(self, previous_ms: int | None, clean_ms: int) -> int:
        threshold = self.next_ms(previous_ms)
        while self.next_ms(threshold) <= clean_ms:
            threshold = self.next_ms(threshold)
        return threshold


DEFAULT_SCHEDULE: Final = EmissionSchedule(first_ms=3_000, phases=((30_000, 5_000),), final_step_ms=15_000)
FAST_SCHEDULE: Final = EmissionSchedule(first_ms=2_000, phases=((12_000, 2_000), (30_000, 5_000)), final_step_ms=15_000)
SCHEDULES: Final[dict[ScheduleName, EmissionSchedule]] = {"default": DEFAULT_SCHEDULE, "fast": FAST_SCHEDULE}


def normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return vectors / np.maximum(norms, 1e-12)


def window_starts(num_samples: int) -> list[int]:
    if num_samples <= 0:
        return []
    if num_samples < WINDOW_SAMPLES:
        return [0]
    return list(range(0, num_samples - WINDOW_SAMPLES + 1, HOP_SAMPLES))


def fit_window(samples: np.ndarray) -> np.ndarray:
    if len(samples) >= WINDOW_SAMPLES:
        return samples[:WINDOW_SAMPLES]
    return np.resize(samples, WINDOW_SAMPLES)


def utterance_windows(samples: np.ndarray) -> np.ndarray:
    starts = window_starts(len(samples))
    if not starts:
        return np.zeros((0, WINDOW_SAMPLES), dtype=np.float32)
    return np.stack([fit_window(samples[start : start + WINDOW_SAMPLES]) for start in starts])


def mean_embedding(window_embeddings: np.ndarray) -> np.ndarray:
    return normalize(normalize(window_embeddings).mean(axis=0))


def embed_utterance(samples: np.ndarray, embed_windows: EmbedWindows) -> np.ndarray:
    return mean_embedding(embed_windows(utterance_windows(samples)))


@dataclass(frozen=True)
class Emission:
    speaker: int
    embedding: np.ndarray
    clean_speech_ms: int
    at_ms: int

    def to_wire(self) -> dict[str, object]:
        return {
            "type": "embedding",
            "speaker": self.speaker,
            "embedding": [float(value) for value in self.embedding],
            "cleanSpeechMs": self.clean_speech_ms,
            "atMs": self.at_ms,
        }


@dataclass
class SpeakerTrack:
    pending: list[np.ndarray] = field(default_factory=list)
    clean_samples: int = 0
    embedding_sum: np.ndarray = field(default_factory=lambda: np.zeros(EMBED_DIMS, dtype=np.float64))
    window_count: int = 0
    last_threshold_ms: int | None = None

    @property
    def clean_ms(self) -> int:
        return self.clean_samples // SAMPLES_PER_MS


class RollingEmbeddings:
    def __init__(self, embed_windows: EmbedWindows, schedule: EmissionSchedule = DEFAULT_SCHEDULE) -> None:
        self._embed_windows = embed_windows
        self._schedule = schedule
        self._tracks: dict[int, SpeakerTrack] = {}

    def add_frames(self, clean: np.ndarray, audio: np.ndarray, at_ms: int) -> list[Emission]:
        frames = audio[: len(clean) * SAMPLES_PER_FRAME].reshape(len(clean), SAMPLES_PER_FRAME)
        for speaker in np.unique(clean[clean >= 0]):
            track = self._tracks.setdefault(int(speaker), SpeakerTrack())
            speech = frames[clean == speaker].reshape(-1)
            track.pending.append(speech)
            track.clean_samples += len(speech)
        return [
            self._emit(speaker, track, at_ms)
            for speaker, track in sorted(self._tracks.items())
            if track.clean_ms >= self._schedule.next_ms(track.last_threshold_ms)
        ]

    def _emit(self, speaker: int, track: SpeakerTrack, at_ms: int) -> Emission:
        tail = np.concatenate(track.pending)
        starts = list(range(0, len(tail) - WINDOW_SAMPLES + 1, HOP_SAMPLES))
        if starts:
            windows = np.stack([tail[start : start + WINDOW_SAMPLES] for start in starts])
            track.embedding_sum += normalize(self._embed_windows(windows)).sum(axis=0)
            track.window_count += len(starts)
        track.pending = [tail[len(starts) * HOP_SAMPLES :]]
        track.last_threshold_ms = self._schedule.latest_ms(track.last_threshold_ms, track.clean_ms)
        return Emission(
            speaker=speaker,
            embedding=normalize(track.embedding_sum).astype(np.float32),
            clean_speech_ms=track.clean_ms,
            at_ms=at_ms,
        )
