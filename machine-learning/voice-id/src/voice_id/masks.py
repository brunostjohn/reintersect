from dataclasses import dataclass

import numpy as np

from voice_id.constants import (
    ACTIVITY_THRESHOLD,
    CLIP_MAX_MS,
    CLIP_MIN_MS,
    FRAME_MS,
    MAX_CLIPS,
    NUM_SPEAKERS,
    PROBS_PER_FRAME,
)

NO_SPEAKER = -1
SPEAKER_BITS = np.arange(NUM_SPEAKERS, dtype=np.uint8)


@dataclass(frozen=True)
class Span:
    start_frame: int
    end_frame: int

    @property
    def frames(self) -> int:
        return self.end_frame - self.start_frame

    @property
    def start_ms(self) -> int:
        return self.start_frame * FRAME_MS

    @property
    def end_ms(self) -> int:
        return self.end_frame * FRAME_MS

    def to_wire(self) -> dict[str, int]:
        return {"startMs": self.start_ms, "endMs": self.end_ms}


@dataclass(frozen=True)
class Segment:
    start_ms: int
    end_ms: int
    speaker: int

    def to_wire(self) -> dict[str, int]:
        return {"startMs": self.start_ms, "endMs": self.end_ms, "speaker": self.speaker}


def probs_to_masks(probs: np.ndarray) -> np.ndarray:
    active = probs > ACTIVITY_THRESHOLD
    padding = -len(active) % PROBS_PER_FRAME
    padded = np.pad(active, ((0, padding), (0, 0)))
    pooled = padded.reshape(-1, PROBS_PER_FRAME, NUM_SPEAKERS).any(axis=1)
    weights = np.left_shift(1, SPEAKER_BITS.astype(np.uint16))
    return (pooled.astype(np.uint16) @ weights).astype(np.uint8)


def speaker_bits(masks: np.ndarray) -> np.ndarray:
    return (masks[:, None] >> SPEAKER_BITS) & 1


def clean_speakers(masks: np.ndarray) -> np.ndarray:
    bits = speaker_bits(masks)
    single = bits.sum(axis=1) == 1
    return np.where(single, bits.argmax(axis=1), NO_SPEAKER).astype(np.int16)


def runs(flags: np.ndarray, offset: int = 0) -> list[Span]:
    edges = np.diff(np.concatenate([[0], flags.astype(np.int8), [0]]))
    starts = np.flatnonzero(edges == 1)
    ends = np.flatnonzero(edges == -1)
    return [Span(int(start) + offset, int(end) + offset) for start, end in zip(starts, ends, strict=True)]


def masks_to_segments(masks: np.ndarray, start_frame: int = 0) -> list[Segment]:
    bits = speaker_bits(masks)
    segments = [
        Segment(span.start_ms, span.end_ms, speaker)
        for speaker in range(NUM_SPEAKERS)
        for span in runs(bits[:, speaker].astype(bool), start_frame)
    ]
    return sorted(segments, key=lambda segment: (segment.start_ms, segment.speaker))


def active_speakers(masks: np.ndarray) -> list[int]:
    return [int(speaker) for speaker in np.flatnonzero(speaker_bits(masks).any(axis=0))]


def active_frames(masks: np.ndarray, speaker: int) -> int:
    return int(speaker_bits(masks)[:, speaker].sum())


def best_clips(
    spans: list[Span],
    max_clips: int = MAX_CLIPS,
    min_ms: int = CLIP_MIN_MS,
    max_ms: int = CLIP_MAX_MS,
) -> list[Span]:
    max_frames = max_ms // FRAME_MS
    eligible = [span for span in spans if span.end_ms - span.start_ms >= min_ms]
    ranked = sorted(eligible, key=lambda span: (-span.frames, span.start_frame))[:max_clips]
    return [centered(span, max_frames) for span in ranked]


def centered(span: Span, max_frames: int) -> Span:
    if span.frames <= max_frames:
        return span
    start = span.start_frame + (span.frames - max_frames) // 2
    return Span(start, start + max_frames)
