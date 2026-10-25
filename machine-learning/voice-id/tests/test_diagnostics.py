import numpy as np

from voice_id.eval.ami import RefSegment
from voice_id.eval.diagnostics import diagnose
from voice_id.eval.scoring import hypothesis_from, meeting_truth
from voice_id.eval.sweep import Enrollment, MeetingCase, pooled
from voice_id.eval.systems import SystemOutput
from voice_id.matcher import Thresholds

REFERENCE = [RefSegment(0.0, 4.0, "alice"), RefSegment(4.0, 8.0, "bob"), RefSegment(8.0, 10.0, "carol")]
THRESHOLDS = Thresholds(0.6, 0.05)


def unit(axis: int) -> np.ndarray:
    vector = np.zeros(256, dtype=np.float32)
    vector[axis] = 1.0
    return vector


def leaning(axis: int, cosine: float) -> np.ndarray:
    return cosine * unit(axis) + np.sqrt(1 - cosine**2) * unit(9)


def case() -> MeetingCase:
    output = SystemOutput(
        duration_ms=10_000,
        segments=np.asarray([[0.0, 4.0, 0], [4.0, 10.0, 1]]),
        emission_cluster=np.asarray([0, 0, 0, 1, 1]),
        emission_at_ms=np.asarray([1_000, 2_000, 3_000, 5_000, 6_000]),
        emission_clean_ms=np.asarray([3_000, 8_000, 13_000, 3_000, 8_000]),
        emission_embedding=np.stack([leaning(0, 0.55), unit(0), unit(0), unit(1), unit(1)]),
    )
    truth = meeting_truth("m", 10_000, REFERENCE, [(0.0, 10.0)], frozenset({"alice", "bob"}))
    enrollment = Enrollment(np.asarray(["alice", "bob"]), np.stack([unit(0), unit(1)]))
    return MeetingCase(truth, hypothesis_from(output.segments, 1_000), output, enrollment, streaming=True)


def test_diagnose_times_each_stage_on_the_dominant_cluster() -> None:
    result = diagnose([case()], THRESHOLDS, lock_after=2)
    rows = {row["speaker"]: row for row in result["speakers"]}
    assert set(rows) == {"alice", "bob"}
    alice, bob = rows["alice"], rows["bob"]
    assert (alice["cluster"], alice["firstSpeechS"]) == (0, 0.0)
    assert (alice["toFirstEmissionS"], alice["toFirstHintS"], alice["toFirstAcceptS"], alice["toLockS"]) == (
        1.0,
        1.0,
        2.0,
        3.0,
    )
    assert alice["cleanMsAtFirstAccept"] == 8_000
    assert np.allclose(alice["earlyCorrect"], [0.55, 1.0, 1.0], atol=1e-3)
    assert np.allclose(alice["earlyBestWrong"], [0.0, 0.0, 0.0], atol=1e-3)
    assert (bob["cluster"], bob["toFirstAcceptS"], bob["toLockS"]) == (1, 1.0, 2.0)
    assert result["pooled"]["toLockS"] == 2.5
    assert result["pooled"]["emission1"]["correct"] > 0.7


def test_lock_after_one_locks_on_the_first_accept() -> None:
    rows = {row["speaker"]: row for row in diagnose([case()], THRESHOLDS, lock_after=1)["speakers"]}
    assert rows["alice"]["toLockS"] == 2.0
    assert rows["bob"]["toLockS"] == 1.0
    assert pooled([case()], THRESHOLDS, live=True, lock_after=1).summary()["idAccuracy"] is not None


def test_report_renders_diagnostics_and_lock_tables() -> None:
    from voice_id.eval.analysis import lock_experiment
    from voice_id.eval.report import render_markdown

    summary = pooled([case()], THRESHOLDS, live=True).summary()
    point = {"accept": 0.6, "suggest": 0.5, "margin": 0.05, **summary}
    diarization = {key: {"der": 0.2, "jer": 0.2} for key in ("collar0_00", "collar0_25")}
    system = {
        "label": "A label",
        "pooled": {"diarization": diarization, "id": summary, "idFinal": summary},
        "operatingPoint": {"accept": 0.6, "suggest": 0.5, "margin": 0.05, "meetsFalseAcceptTarget": True},
        "callout": point,
        "byAccept": [point],
        "perMeeting": {"m": {"diarization": diarization, "id": summary, "unknown": ["carol"]}},
        "capSweep": [{"cap": 4, **summary}],
        "diagnostics": diagnose([case()], THRESHOLDS, lock_after=2),
        "lockExperiment": lock_experiment([case()], 0.05),
    }
    report = {
        "runId": "run",
        "mode": "smoke",
        "testMeetings": ["m"],
        "options": {"enrollChannel": "room", "emission": "fast", "systems": ["A"]},
        "models": {"diarizer": "d", "embedder": "e"},
        "budget": {
            "estimatedUsd": 0.0,
            "limitUsd": 1.0,
            "gpuSeconds": 0,
            "deepgramAudioSeconds": 0,
            "abortedReason": None,
        },
        "notes": [],
        "systems": {"A": system},
    }
    markdown = render_markdown(report)
    assert "## Latency diagnostics" in markdown
    assert "| A | m | alice | 0 | 0.0 | 1.0 | 1.0 | 2.0 | 3.0 | 8000 |" in markdown
    assert markdown.count("| A | 0.65 | 0.05 |") == 2
