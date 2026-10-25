import numpy as np

from voice_id.eval.ami import RefSegment
from voice_id.eval.deepgram import Word, availability_ms, parse_results, word_frames, word_segments
from voice_id.eval.scoring import hypothesis_from, label_grid, meeting_truth, person_index, score_meeting
from voice_id.eval.sweep import Enrollment, MeetingCase, best_point, final_changes, score_case, streaming_changes
from voice_id.eval.systems import SystemOutput
from voice_id.masks import NO_SPEAKER
from voice_id.matcher import EnrolledPerson, Thresholds


def test_deepgram_results_carry_real_time_availability() -> None:
    message = {
        "type": "Results",
        "is_final": True,
        "start": 1.0,
        "duration": 1.0,
        "channel": {"alternatives": [{"words": [{"start": 1.1, "end": 1.4, "speaker": 2}]}]},
    }
    assert availability_ms(2_000, 6_000, 4.0) == 3_000
    assert parse_results(message, sent_ms=6_000, pacing=4.0) == [Word(1.1, 1.4, 2, 3_000)]
    assert parse_results({**message, "is_final": False}, 6_000, 4.0) == []
    assert parse_results({"type": "Metadata"}, 6_000, 4.0) == []


def test_word_segments_merge_small_gaps_per_speaker() -> None:
    words = [Word(0.0, 0.5, 0, 0), Word(0.6, 1.0, 0, 0), Word(2.0, 2.5, 0, 0), Word(0.8, 1.2, 1, 0)]
    assert word_segments(words, merge_gap_s=0.3) == [(0.0, 1.0, 0), (0.8, 1.2, 1), (2.0, 2.5, 0)]


def test_word_frames_mark_clean_frames_and_availability() -> None:
    words = [Word(0.0, 0.4, 3, 900), Word(0.32, 0.64, 5, 1_200)]
    clean, available = word_frames(words, 10)
    assert clean.tolist()[:9] == [3, 3, 3, 3, NO_SPEAKER, 5, 5, 5, NO_SPEAKER]
    assert available.tolist()[:8] == [900, 900, 900, 900, 1_200, 1_200, 1_200, 1_200]


REFERENCE = [RefSegment(0.0, 4.0, "alice"), RefSegment(4.0, 8.0, "bob"), RefSegment(8.0, 10.0, "carol")]


def truth(enrolled: set[str]) -> object:
    return meeting_truth("m", 10_000, REFERENCE, [(0.0, 10.0)], frozenset(enrolled))


def test_score_meeting_counts_accuracy_false_accepts_latency_and_flips() -> None:
    meeting = truth({"alice", "bob"})
    hypothesis = hypothesis_from(np.asarray([[0.0, 4.0, 0], [4.0, 10.0, 1]]), 1_000)
    index = person_index(meeting, {"alice", "bob"})
    changes = [(1_000, 0, "alice"), (6_000, 1, "bob"), (9_000, 1, None)]
    hints = [(500, 0, "alice"), (4_500, 1, "bob"), (9_000, 1, None)]
    labels = label_grid(changes, hypothesis, index, 1_000)
    counts = score_meeting(meeting, hypothesis, labels, label_grid(hints, hypothesis, index, 1_000))
    summary = counts.summary()
    assert np.isclose(summary["idAccuracy"], (3.0 + 2.0) / 8.0)
    assert np.isclose(summary["falseAcceptRate"], 1.0 / 2.0)
    assert counts.latencies_s == [1.0, 2.0]
    assert counts.suggest_latencies_s == [0.5, 0.5]
    assert summary["firstSuggestOrBetterMedianS"] == 0.5
    assert counts.flips == 0
    assert counts.never_named == 0
    assert counts.never_suggested == 0


def test_flips_count_name_changes_within_a_speakers_solo_speech() -> None:
    meeting = truth({"alice", "bob"})
    hypothesis = hypothesis_from(np.asarray([[0.0, 4.0, 0]]), 1_000)
    index = person_index(meeting, {"alice", "bob"})
    changes = [(0, 0, "alice"), (1_000, 0, "bob"), (2_000, 0, None), (3_000, 0, "alice")]
    labels = label_grid(changes, hypothesis, index, 1_000)
    counts = score_meeting(meeting, hypothesis, labels, labels)
    assert counts.flips == 2
    assert counts.never_suggested == 1
    assert np.isclose(counts.summary()["wrongNameRate"], 1.0 / 8.0)


def unit(axis: int) -> np.ndarray:
    vector = np.zeros(256, dtype=np.float32)
    vector[axis] = 1.0
    return vector


def test_score_case_replays_streaming_emissions() -> None:
    output = SystemOutput(
        duration_ms=10_000,
        segments=np.asarray([[0.0, 4.0, 0], [4.0, 10.0, 1]]),
        emission_cluster=np.asarray([0, 0, 1, 1]),
        emission_at_ms=np.asarray([1_000, 2_000, 5_000, 6_000]),
        emission_clean_ms=np.asarray([3_000, 8_000, 3_000, 8_000]),
        emission_embedding=np.stack([unit(0), unit(0), unit(1), unit(1)]),
    )
    enrollment = Enrollment(np.asarray(["alice", "bob"]), np.stack([unit(0), unit(1)]))
    meeting = truth({"alice", "bob"})
    case = MeetingCase(meeting, hypothesis_from(output.segments, 1_000), output, enrollment, streaming=True)
    live = score_case(case, Thresholds(0.6, 0.05), live=True).summary()
    final = score_case(case, Thresholds(0.6, 0.05), live=False).summary()
    assert np.isclose(live["idAccuracy"], (3.0 + 3.0) / 8.0)
    assert live["firstSuggestOrBetterMedianS"] == 1.0
    assert np.isclose(final["idAccuracy"], 1.0)
    assert np.isclose(final["falseAcceptRate"], 1.0)


def test_final_changes_keep_each_clusters_last_name() -> None:
    assert final_changes([(5, 0, "a"), (9, 0, None), (7, 1, "b")]) == [(0, 1, "b")]


def test_best_point_respects_the_false_accept_target() -> None:
    points = [
        {"accept": 0.5, "margin": 0.03, "idAccuracy": 0.9, "falseAcceptRate": 0.1},
        {"accept": 0.6, "margin": 0.03, "idAccuracy": 0.8, "falseAcceptRate": 0.01},
        {"accept": 0.7, "margin": 0.05, "idAccuracy": 0.8, "falseAcceptRate": 0.0},
    ]
    assert best_point(points) == points[2]
    assert best_point(points[:1]) is None


def test_streaming_hints_track_suggestions_before_accepts() -> None:
    output = SystemOutput(
        duration_ms=10_000,
        segments=np.asarray([[0.0, 4.0, 0]]),
        emission_cluster=np.asarray([0, 0]),
        emission_at_ms=np.asarray([1_000, 2_000]),
        emission_clean_ms=np.asarray([2_000, 4_000]),
        emission_embedding=np.stack([unit(0) * 0.55 + unit(2) * 0.835, unit(0)]),
    )
    persons = [EnrolledPerson("alice", unit(0)[None, :]), EnrolledPerson("bob", unit(1)[None, :])]
    shown, hints = streaming_changes(output, persons, Thresholds(0.6, 0.05))
    assert shown == [(2_000, 0, "alice")]
    assert hints == [(1_000, 0, "alice")]
