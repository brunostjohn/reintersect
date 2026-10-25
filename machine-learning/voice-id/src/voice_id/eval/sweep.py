from dataclasses import dataclass

import numpy as np

from voice_id.eval.config import ACCEPT_GRID, CAP_GRID, MARGIN_GRID, MAX_FALSE_ACCEPT
from voice_id.eval.scoring import (
    Hypothesis,
    IdCounts,
    LabelChange,
    MeetingTruth,
    grid_size,
    label_grid,
    person_index,
    score_meeting,
)
from voice_id.eval.systems import SystemOutput
from voice_id.matcher import (
    LOCK_AFTER_ACCEPTS,
    EnrolledPerson,
    SessionMatcher,
    Thresholds,
    add_sample,
    assign_offline,
    decide,
)


@dataclass(frozen=True)
class Enrollment:
    person_ids: np.ndarray
    embeddings: np.ndarray


@dataclass(frozen=True)
class MeetingCase:
    truth: MeetingTruth
    hypothesis: Hypothesis
    output: SystemOutput
    enrollment: Enrollment
    streaming: bool


def enrolled_persons(case: MeetingCase, cap: int | None) -> list[EnrolledPerson]:
    persons = []
    for person_id in sorted(case.truth.enrolled):
        rows = case.enrollment.embeddings[case.enrollment.person_ids == person_id]
        if cap is not None:
            capped = rows[:0]
            for row in rows:
                capped = add_sample(capped, row, cap)
            rows = capped
        if len(rows):
            persons.append(EnrolledPerson(person_id, rows))
    return persons


def streaming_changes(
    output: SystemOutput, persons: list[EnrolledPerson], thresholds: Thresholds, lock_after: int = LOCK_AFTER_ACCEPTS
) -> tuple[list[LabelChange], list[LabelChange]]:
    matcher = SessionMatcher(persons, thresholds, lock_after)
    order = np.lexsort((output.emission_cluster, output.emission_at_ms))
    shown: list[LabelChange] = []
    hints: list[LabelChange] = []
    hinted: dict[int, str | None] = {}
    for row in order:
        at_ms, cluster = int(output.emission_at_ms[row]), int(output.emission_cluster[row])
        observed = matcher.observe(cluster, output.emission_embedding[row])
        shown.extend((at_ms, changed, person) for changed, person in observed.items())
        hinted.setdefault(cluster, None)
        for known, previous in list(hinted.items()):
            current = matcher.hinted(known)
            if current != previous:
                hints.append((at_ms, known, current))
                hinted[known] = current
    return shown, hints


def offline_changes(
    output: SystemOutput, persons: list[EnrolledPerson], thresholds: Thresholds
) -> tuple[list[LabelChange], list[LabelChange]]:
    queries = {int(cluster): output.emission_embedding[row] for row, cluster in enumerate(output.emission_cluster)}
    labels = assign_offline(queries, persons, thresholds)
    decisions = {cluster: decide(query, persons, thresholds) for cluster, query in queries.items()}
    hints = {cluster: person for cluster, person in labels.items() if person is not None}
    suggested = sorted(
        (cluster for cluster, decision in decisions.items() if decision.kind != "unknown" and cluster not in hints),
        key=lambda cluster: (-decisions[cluster].score, cluster),
    )
    for cluster in suggested:
        person_id = decisions[cluster].person_id
        if person_id not in hints.values():
            hints[cluster] = person_id
    shown = [(0, cluster, person) for cluster, person in labels.items() if person is not None]
    return shown, [(0, cluster, person) for cluster, person in hints.items()]


def final_changes(changes: list[LabelChange]) -> list[LabelChange]:
    final = {cluster: person for _, cluster, person in sorted(changes, key=lambda change: change[0])}
    return [(0, cluster, person) for cluster, person in final.items() if person is not None]


def score_case(
    case: MeetingCase,
    thresholds: Thresholds,
    live: bool,
    cap: int | None = None,
    lock_after: int = LOCK_AFTER_ACCEPTS,
) -> IdCounts:
    persons = enrolled_persons(case, cap)
    if case.streaming:
        shown, hints = streaming_changes(case.output, persons, thresholds, lock_after)
        if not live:
            shown, hints = final_changes(shown), final_changes(hints)
    else:
        shown, hints = offline_changes(case.output, persons, thresholds)
    size = grid_size(case.truth.duration_ms)
    index = person_index(case.truth, {person.person_id for person in persons})
    labels = label_grid(shown, case.hypothesis, index, size)
    return score_meeting(case.truth, case.hypothesis, labels, label_grid(hints, case.hypothesis, index, size))


def pooled(
    cases: list[MeetingCase],
    thresholds: Thresholds,
    live: bool,
    cap: int | None = None,
    lock_after: int = LOCK_AFTER_ACCEPTS,
) -> IdCounts:
    total = IdCounts()
    for case in cases:
        total = total.merge(score_case(case, thresholds, live, cap, lock_after))
    return total


def point_summary(cases: list[MeetingCase], thresholds: Thresholds, live: bool) -> dict[str, object]:
    return {
        "accept": thresholds.accept,
        "suggest": round(thresholds.suggest, 3),
        "margin": thresholds.margin,
        **pooled(cases, thresholds, live).summary(),
    }


def best_point(points: list[dict[str, object]]) -> dict[str, object] | None:
    eligible = [
        point
        for point in points
        if point["idAccuracy"] is not None
        and (point["falseAcceptRate"] is None or point["falseAcceptRate"] <= MAX_FALSE_ACCEPT)
    ]
    if not eligible:
        return None
    return max(eligible, key=lambda point: (point["idAccuracy"], point["accept"], point["margin"]))


def sweep(cases: list[MeetingCase], live: bool) -> dict[str, object]:
    points = [
        point_summary(cases, Thresholds(accept, margin), live) for accept in ACCEPT_GRID for margin in MARGIN_GRID
    ]
    lowest_false_accept = min(
        points, key=lambda point: point["falseAcceptRate"] if point["falseAcceptRate"] is not None else 0.0
    )
    return {"points": points, "best": best_point(points), "lowestFalseAccept": lowest_false_accept}


def cap_sweep(cases: list[MeetingCase], thresholds: Thresholds, live: bool) -> list[dict[str, object]]:
    return [{"cap": cap, **pooled(cases, thresholds, live, cap).summary()} for cap in CAP_GRID]
