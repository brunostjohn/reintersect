from dataclasses import dataclass, field
from typing import Final

import numpy as np

from voice_id.eval.scoring import GRID_MS, first_true
from voice_id.eval.sweep import MeetingCase, enrolled_persons
from voice_id.matcher import EnrolledPerson, SessionMatcher, Thresholds, person_score

FIRST_EMISSIONS: Final = 3


@dataclass
class ClusterTrace:
    first_emission_ms: int | None = None
    first_hint_ms: dict[str, int] = field(default_factory=dict)
    first_accept_ms: dict[str, int] = field(default_factory=dict)
    accept_clean_ms: dict[str, int] = field(default_factory=dict)
    lock_ms: dict[str, int] = field(default_factory=dict)
    early_embeddings: list[np.ndarray] = field(default_factory=list)


def trace_clusters(
    case: MeetingCase, persons: list[EnrolledPerson], thresholds: Thresholds, lock_after: int
) -> dict[int, ClusterTrace]:
    output = case.output
    matcher = SessionMatcher(persons, thresholds, lock_after)
    traces: dict[int, ClusterTrace] = {}
    for row in np.lexsort((output.emission_cluster, output.emission_at_ms)):
        at_ms, cluster = int(output.emission_at_ms[row]), int(output.emission_cluster[row])
        trace = traces.setdefault(cluster, ClusterTrace())
        if trace.first_emission_ms is None:
            trace.first_emission_ms = at_ms
        if len(trace.early_embeddings) < FIRST_EMISSIONS:
            trace.early_embeddings.append(output.emission_embedding[row])
        matcher.observe(cluster, output.emission_embedding[row])
        for person, events in (
            (matcher.hinted(cluster), trace.first_hint_ms),
            (matcher.shown(cluster), trace.first_accept_ms),
            (matcher.locked(cluster), trace.lock_ms),
        ):
            if person is not None:
                events.setdefault(person, at_ms)
        shown = matcher.shown(cluster)
        if shown is not None:
            trace.accept_clean_ms.setdefault(shown, int(output.emission_clean_ms[row]))
    return traces


def dominant_cluster(case: MeetingCase, row: int) -> int | None:
    reference = case.truth.reference & case.truth.uem
    solo = reference[row] & (reference.sum(axis=0) == 1)
    overlap = (case.hypothesis.activity & solo).sum(axis=1)
    if len(overlap) == 0 or overlap.max() == 0:
        return None
    return case.hypothesis.clusters[int(overlap.argmax())]


def since_s(event_ms: int | None, start_ms: int) -> float | None:
    return None if event_ms is None else (event_ms - start_ms) / 1000


def early_scores(trace: ClusterTrace, persons: list[EnrolledPerson], speaker: str) -> tuple[list[float], list[float]]:
    correct = next(person for person in persons if person.person_id == speaker)
    wrong = [person for person in persons if person.person_id != speaker]
    right = [person_score(embedding, correct.samples) for embedding in trace.early_embeddings]
    best_wrong = [
        max((person_score(embedding, person.samples) for person in wrong), default=-1.0)
        for embedding in trace.early_embeddings
    ]
    return right, best_wrong


def speaker_rows(case: MeetingCase, thresholds: Thresholds, lock_after: int) -> list[dict[str, object]]:
    persons = enrolled_persons(case, None)
    traces = trace_clusters(case, persons, thresholds, lock_after)
    rows = []
    for row, speaker in enumerate(case.truth.speakers):
        first = first_true(case.truth.reference[row] & case.truth.uem)
        if speaker not in case.truth.enrolled or first is None:
            continue
        start_ms = first * GRID_MS
        cluster = dominant_cluster(case, row)
        trace = traces.get(cluster, ClusterTrace()) if cluster is not None else ClusterTrace()
        right, wrong = early_scores(trace, persons, speaker)
        rows.append(
            {
                "meeting": case.truth.meeting,
                "speaker": speaker,
                "cluster": cluster,
                "firstSpeechS": start_ms / 1000,
                "toFirstEmissionS": since_s(trace.first_emission_ms, start_ms),
                "toFirstHintS": since_s(trace.first_hint_ms.get(speaker), start_ms),
                "toFirstAcceptS": since_s(trace.first_accept_ms.get(speaker), start_ms),
                "toLockS": since_s(trace.lock_ms.get(speaker), start_ms),
                "cleanMsAtFirstAccept": trace.accept_clean_ms.get(speaker),
                "earlyCorrect": right,
                "earlyBestWrong": wrong,
            }
        )
    return rows


def median_of(values: list[float | None]) -> float | None:
    present = [value for value in values if value is not None]
    return float(np.median(present)) if present else None


def pooled_rows(rows: list[dict[str, object]]) -> dict[str, object]:
    keys = ("toFirstEmissionS", "toFirstHintS", "toFirstAcceptS", "toLockS", "cleanMsAtFirstAccept")
    summary: dict[str, object] = {key: median_of([row[key] for row in rows]) for key in keys}
    summary["never"] = {key: sum(row[key] is None for row in rows) for key in keys[:4]}
    for index in range(FIRST_EMISSIONS):
        right = [row["earlyCorrect"][index] for row in rows if len(row["earlyCorrect"]) > index]
        wrong = [row["earlyBestWrong"][index] for row in rows if len(row["earlyBestWrong"]) > index]
        summary[f"emission{index + 1}"] = {"correct": median_of(right), "bestWrong": median_of(wrong)}
    summary["speakers"] = len(rows)
    return summary


def diagnose(cases: list[MeetingCase], thresholds: Thresholds, lock_after: int) -> dict[str, object]:
    rows = [row for case in cases for row in speaker_rows(case, thresholds, lock_after)]
    return {
        "accept": thresholds.accept,
        "margin": thresholds.margin,
        "lockAfter": lock_after,
        "speakers": rows,
        "pooled": pooled_rows(rows),
    }
