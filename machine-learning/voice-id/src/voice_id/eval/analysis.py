from typing import TypeAlias

from voice_id.eval.ami import Interval, RefSegment
from voice_id.eval.config import (
    CALLOUT_ACCEPT,
    LOCK_EXPERIMENT_ACCEPTS,
    LOCK_EXPERIMENT_VALUES,
    SYSTEM_LABELS,
    SystemName,
)
from voice_id.eval.der import DiarizationScorer
from voice_id.eval.diagnostics import diagnose
from voice_id.eval.sweep import MeetingCase, cap_sweep, pooled, score_case, sweep
from voice_id.matcher import Thresholds

References: TypeAlias = dict[str, tuple[list[RefSegment], list[Interval]]]


def analyze_system(name: SystemName, cases: list[MeetingCase], references: References) -> dict[str, object]:
    streaming = all(case.streaming for case in cases)
    scorer = DiarizationScorer()
    per_meeting: dict[str, dict[str, object]] = {}
    for case in cases:
        reference, uem = references[case.truth.meeting]
        per_meeting[case.truth.meeting] = {
            "diarization": scorer.add(case.truth.meeting, reference, case.output.segments, uem),
            "enrolled": sorted(case.truth.enrolled),
            "unknown": sorted(set(case.truth.speakers) - case.truth.enrolled),
        }
    swept = sweep(cases, live=True)
    point = swept["best"] or swept["lowestFalseAccept"]
    thresholds = Thresholds(float(point["accept"]), float(point["margin"]))
    by_accept = [entry for entry in swept["points"] if entry["margin"] == thresholds.margin]
    callout = next(entry for entry in by_accept if abs(entry["accept"] - CALLOUT_ACCEPT) < 1e-9)
    for case in cases:
        entry = per_meeting[case.truth.meeting]
        entry["id"] = score_case(case, thresholds, live=True).summary()
        if streaming:
            entry["idFinal"] = score_case(case, thresholds, live=False).summary()
    summary: dict[str, object] = {
        "diarization": scorer.pooled(),
        "id": pooled(cases, thresholds, live=True).summary(),
    }
    extras: dict[str, object] = {}
    if streaming:
        summary["idFinal"] = pooled(cases, thresholds, live=False).summary()
        extras["diagnostics"] = diagnose(cases, Thresholds(CALLOUT_ACCEPT, thresholds.margin), lock_after=2)
        extras["lockExperiment"] = lock_experiment(cases, thresholds.margin)
    return {
        **extras,
        "label": SYSTEM_LABELS[name],
        "streaming": streaming,
        "operatingPoint": {
            "accept": thresholds.accept,
            "suggest": round(thresholds.suggest, 3),
            "margin": thresholds.margin,
            "meetsFalseAcceptTarget": swept["best"] is not None,
        },
        "pooled": summary,
        "byAccept": by_accept,
        "callout": callout,
        "perMeeting": per_meeting,
        "sweep": swept,
        "capSweep": cap_sweep(cases, thresholds, live=True),
    }


def lock_experiment(cases: list[MeetingCase], margin: float) -> list[dict[str, object]]:
    return [
        {"accept": accept, "margin": margin, "lockAfter": lock_after}
        | pooled(cases, Thresholds(accept, margin), live=True, lock_after=lock_after).summary()
        for accept in LOCK_EXPERIMENT_ACCEPTS
        for lock_after in LOCK_EXPERIMENT_VALUES
    ]
