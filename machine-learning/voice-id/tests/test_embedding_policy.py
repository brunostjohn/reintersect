import numpy as np

from voice_id.constants import EMBED_DIMS, SAMPLES_PER_FRAME, WINDOW_SAMPLES
from voice_id.embedding_policy import (
    DEFAULT_SCHEDULE,
    FAST_SCHEDULE,
    EmissionSchedule,
    RollingEmbeddings,
    embed_utterance,
    fit_window,
    utterance_windows,
    window_starts,
)


class CountingEmbedder:
    def __init__(self) -> None:
        self.windows = 0

    def __call__(self, windows: np.ndarray) -> np.ndarray:
        assert windows.shape[1] == WINDOW_SAMPLES
        self.windows += len(windows)
        vectors = np.zeros((len(windows), EMBED_DIMS), dtype=np.float32)
        vectors[:, 0] = 1.0
        vectors[:, 1] = windows.mean(axis=1)
        return vectors


def thresholds_until(schedule: EmissionSchedule, limit_ms: int) -> list[int]:
    thresholds = [schedule.next_ms(None)]
    while thresholds[-1] < limit_ms:
        thresholds.append(schedule.next_ms(thresholds[-1]))
    return thresholds


def test_default_schedule_emits_at_three_seconds_then_every_five_then_fifteen() -> None:
    assert thresholds_until(DEFAULT_SCHEDULE, 70_000) == [
        3_000,
        8_000,
        13_000,
        18_000,
        23_000,
        28_000,
        33_000,
        48_000,
        63_000,
        78_000,
    ]


def test_fast_schedule_emits_every_two_seconds_until_twelve_then_continues_the_default_cadence() -> None:
    assert thresholds_until(FAST_SCHEDULE, 50_000) == [
        2_000,
        4_000,
        6_000,
        8_000,
        10_000,
        12_000,
        17_000,
        22_000,
        27_000,
        32_000,
        47_000,
        62_000,
    ]


def test_latest_threshold_skips_crossed_thresholds() -> None:
    assert DEFAULT_SCHEDULE.latest_ms(None, 3_000) == 3_000
    assert DEFAULT_SCHEDULE.latest_ms(3_000, 20_000) == 18_000
    assert FAST_SCHEDULE.latest_ms(None, 7_000) == 6_000


def test_windows_are_two_seconds_with_one_second_hop() -> None:
    assert window_starts(0) == []
    assert window_starts(8_000) == [0]
    assert window_starts(48_000) == [0, 16_000]
    assert utterance_windows(np.ones(50_000, dtype=np.float32)).shape == (2, WINDOW_SAMPLES)


def test_short_audio_is_tiled_to_a_full_window() -> None:
    window = fit_window(np.arange(10, dtype=np.float32))
    assert len(window) == WINDOW_SAMPLES
    assert window[:20].tolist() == list(range(10)) * 2


def test_embed_utterance_is_unit_length() -> None:
    embedding = embed_utterance(np.full(40_000, 0.5, dtype=np.float32), CountingEmbedder())
    assert np.isclose(np.linalg.norm(embedding), 1.0)


def clean_frames(speaker: int, count: int) -> np.ndarray:
    return np.full(count, speaker, dtype=np.int16)


def audio_for(frames: np.ndarray) -> np.ndarray:
    return np.full(len(frames) * SAMPLES_PER_FRAME, 0.1, dtype=np.float32)


def test_rolling_embeddings_emit_at_three_seconds_then_every_five() -> None:
    embedder = CountingEmbedder()
    rolling = RollingEmbeddings(embedder)
    emitted = []
    for call in range(1, 8):
        frames = clean_frames(2, 25)
        emissions = rolling.add_frames(frames, audio_for(frames), call * 2_000)
        emitted += [(emission.at_ms, emission.clean_speech_ms) for emission in emissions]
    assert emitted == [(4_000, 4_000), (8_000, 8_000), (14_000, 14_000)]
    assert embedder.windows == 13


def test_rolling_embeddings_ignore_overlap_and_track_speakers_separately() -> None:
    rolling = RollingEmbeddings(CountingEmbedder())
    frames = np.concatenate([clean_frames(0, 40), clean_frames(-1, 62), clean_frames(1, 25)])
    emissions = rolling.add_frames(frames, audio_for(frames), 10_200)
    assert [(emission.speaker, emission.at_ms) for emission in emissions] == [(0, 10_200)]
    assert emissions[0].to_wire()["cleanSpeechMs"] == 3_200
    assert len(emissions[0].to_wire()["embedding"]) == EMBED_DIMS


def test_rolling_embeddings_follow_the_fast_schedule() -> None:
    rolling = RollingEmbeddings(CountingEmbedder(), FAST_SCHEDULE)
    emitted = []
    for call in range(1, 5):
        frames = clean_frames(0, 25)
        emitted += [emission.clean_speech_ms for emission in rolling.add_frames(frames, audio_for(frames), call)]
    assert emitted == [2_000, 4_000, 6_000, 8_000]
