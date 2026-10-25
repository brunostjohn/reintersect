import numpy as np

from voice_id.masks import (
    NO_SPEAKER,
    Span,
    active_frames,
    active_speakers,
    best_clips,
    clean_speakers,
    masks_to_segments,
    probs_to_masks,
    runs,
)


def probs(frames: int) -> np.ndarray:
    return np.zeros((frames, 8), dtype=np.float32)


def test_probs_to_masks_max_pools_ten_ms_frames_into_eighty_ms_bits() -> None:
    values = probs(20)
    values[3, 0] = 0.9
    values[9:11, 2] = 0.7
    values[17, 7] = 0.51
    masks = probs_to_masks(values)
    assert masks.tolist() == [0b1, 0b100, 0b10000000]


def test_probs_to_masks_uses_a_strict_half_threshold() -> None:
    values = probs(8)
    values[:, 1] = 0.5
    assert probs_to_masks(values).tolist() == [0]


def test_clean_speakers_keeps_only_single_speaker_frames() -> None:
    masks = np.asarray([0, 0b1, 0b11, 0b1000, 0b10000000], dtype=np.uint8)
    assert clean_speakers(masks).tolist() == [NO_SPEAKER, 0, NO_SPEAKER, 3, 7]


def test_masks_to_segments_merges_runs_and_allows_overlap() -> None:
    masks = np.asarray([0b1, 0b1, 0b11, 0b10, 0, 0b1], dtype=np.uint8)
    segments = [segment.to_wire() for segment in masks_to_segments(masks, start_frame=10)]
    assert segments == [
        {"startMs": 800, "endMs": 1040, "speaker": 0},
        {"startMs": 960, "endMs": 1120, "speaker": 1},
        {"startMs": 1200, "endMs": 1280, "speaker": 0},
    ]


def test_speaker_counts() -> None:
    masks = np.asarray([0b1, 0b11, 0, 0b100], dtype=np.uint8)
    assert active_speakers(masks) == [0, 1, 2]
    assert active_frames(masks, 0) == 2


def test_runs_finds_contiguous_spans() -> None:
    flags = np.asarray([True, True, False, True])
    assert runs(flags) == [Span(0, 2), Span(3, 4)]


def test_best_clips_ranks_by_length_and_centres_long_spans() -> None:
    spans = [Span(0, 30), Span(100, 140), Span(200, 400), Span(500, 537)]
    clips = best_clips(spans, max_clips=2)
    assert clips == [Span(237, 362), Span(100, 140)]
    assert all(3_000 <= clip.end_ms - clip.start_ms <= 10_000 for clip in clips)
