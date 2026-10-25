import math
from dataclasses import dataclass, field
from typing import Final, TypeAlias

import numpy as np

from voice_id.eval.ami import Interval, RefSegment

GRID_MS: Final = 10
NO_LABEL: Final = -1
MS_PER_HOUR: Final = 3_600_000

LabelChange: TypeAlias = tuple[int, int, str | None]


@dataclass(frozen=True)
class MeetingTruth:
    meeting: str
    duration_ms: int
    speakers: list[str]
    reference: np.ndarray
    uem: np.ndarray
    enrolled: frozenset[str]


@dataclass(frozen=True)
class Hypothesis:
    clusters: list[int]
    activity: np.ndarray


@dataclass
class IdCounts:
    enrolled_ms: int = 0
    correct_ms: int = 0
    enrolled_solo_ms: int = 0
    wrong_name_ms: int = 0
    unknown_solo_ms: int = 0
    false_accept_ms: int = 0
    flips: int = 0
    speaker_hours: float = 0.0
    latencies_s: list[float] = field(default_factory=list)
    never_named: int = 0
    suggest_latencies_s: list[float] = field(default_factory=list)
    never_suggested: int = 0

    def merge(self, other: "IdCounts") -> "IdCounts":
        return IdCounts(
            enrolled_ms=self.enrolled_ms + other.enrolled_ms,
            correct_ms=self.correct_ms + other.correct_ms,
            enrolled_solo_ms=self.enrolled_solo_ms + other.enrolled_solo_ms,
            wrong_name_ms=self.wrong_name_ms + other.wrong_name_ms,
            unknown_solo_ms=self.unknown_solo_ms + other.unknown_solo_ms,
            false_accept_ms=self.false_accept_ms + other.false_accept_ms,
            flips=self.flips + other.flips,
            speaker_hours=self.speaker_hours + other.speaker_hours,
            latencies_s=self.latencies_s + other.latencies_s,
            never_named=self.never_named + other.never_named,
            suggest_latencies_s=self.suggest_latencies_s + other.suggest_latencies_s,
            never_suggested=self.never_suggested + other.never_suggested,
        )

    def summary(self) -> dict[str, float | int | None]:
        latencies = np.asarray(self.latencies_s)
        suggest = np.asarray(self.suggest_latencies_s)
        return {
            "idAccuracy": ratio(self.correct_ms, self.enrolled_ms),
            "wrongNameRate": ratio(self.wrong_name_ms, self.enrolled_solo_ms),
            "falseAcceptRate": ratio(self.false_accept_ms, self.unknown_solo_ms),
            "flipsPerSpeakerHour": None if self.speaker_hours == 0 else self.flips / self.speaker_hours,
            "firstCorrectNameMedianS": float(np.median(latencies)) if len(latencies) else None,
            "firstCorrectNameP90S": float(np.percentile(latencies, 90)) if len(latencies) else None,
            "neverNamedSpeakers": self.never_named,
            "firstSuggestOrBetterMedianS": float(np.median(suggest)) if len(suggest) else None,
            "firstSuggestOrBetterP90S": float(np.percentile(suggest, 90)) if len(suggest) else None,
            "neverSuggestedSpeakers": self.never_suggested,
            "unknownSoloSeconds": self.unknown_solo_ms / 1000,
        }


def ratio(numerator: float, denominator: float) -> float | None:
    return None if denominator == 0 else numerator / denominator


def grid_size(duration_ms: int) -> int:
    return math.ceil(duration_ms / GRID_MS)


def interval_grid(intervals: list[Interval], size: int) -> np.ndarray:
    grid = np.zeros(size, dtype=bool)
    for start_s, end_s in intervals:
        grid[max(0, round(start_s * 1000 / GRID_MS)) : min(size, round(end_s * 1000 / GRID_MS))] = True
    return grid


def meeting_truth(
    meeting: str, duration_ms: int, segments: list[RefSegment], uem: list[Interval], enrolled: frozenset[str]
) -> MeetingTruth:
    size = grid_size(duration_ms)
    speakers = sorted({segment.speaker for segment in segments})
    reference = np.stack(
        [interval_grid([(s.start_s, s.end_s) for s in segments if s.speaker == speaker], size) for speaker in speakers]
    )
    return MeetingTruth(meeting, duration_ms, speakers, reference, interval_grid(uem, size), enrolled)


def hypothesis_from(segments: np.ndarray, size: int) -> Hypothesis:
    clusters = sorted({int(cluster) for cluster in segments[:, 2]})
    activity = np.zeros((len(clusters), size), dtype=bool)
    for row, cluster in enumerate(clusters):
        spans = [(float(start), float(end)) for start, end, owner in segments if int(owner) == cluster]
        activity[row] = interval_grid(spans, size)
    return Hypothesis(clusters, activity)


def person_index(truth: MeetingTruth, people: set[str]) -> dict[str, int]:
    extras = sorted(people - set(truth.speakers))
    return {person: index for index, person in enumerate([*truth.speakers, *extras])}


def label_grid(changes: list[LabelChange], hypothesis: Hypothesis, index: dict[str, int], size: int) -> np.ndarray:
    labels = np.full((len(hypothesis.clusters), size), NO_LABEL, dtype=np.int16)
    rows = {cluster: row for row, cluster in enumerate(hypothesis.clusters)}
    for at_ms, cluster, person in sorted(changes, key=lambda change: change[0]):
        if cluster in rows:
            labels[rows[cluster], min(size, at_ms // GRID_MS) :] = NO_LABEL if person is None else index[person]
    return labels


def first_true(flags: np.ndarray) -> int | None:
    hits = np.flatnonzero(flags)
    return int(hits[0]) if len(hits) else None


def count_flips(names: np.ndarray) -> int:
    named = names[names != NO_LABEL]
    return int(np.count_nonzero(np.diff(named))) if len(named) else 0


def first_latency_s(reference: np.ndarray, hit: np.ndarray) -> float | None:
    first_speech, first_hit = first_true(reference), first_true(reference & hit)
    if first_speech is None or first_hit is None:
        return None
    return (first_hit - first_speech) * GRID_MS / 1000


def score_meeting(truth: MeetingTruth, hypothesis: Hypothesis, labels: np.ndarray, hints: np.ndarray) -> IdCounts:
    reference = truth.reference & truth.uem
    solo = reference & (reference.sum(axis=0) == 1)
    named = np.where(hypothesis.activity, labels, NO_LABEL)
    hinted = np.where(hypothesis.activity, hints, NO_LABEL)
    any_named = (named != NO_LABEL).any(axis=0)
    shown = named.max(axis=0, initial=NO_LABEL)
    counts = IdCounts(speaker_hours=len(truth.speakers) * truth.duration_ms / MS_PER_HOUR)
    for row, speaker in enumerate(truth.speakers):
        counts.flips += count_flips(shown[solo[row]])
        if speaker not in truth.enrolled:
            counts.unknown_solo_ms += int(solo[row].sum()) * GRID_MS
            counts.false_accept_ms += int((solo[row] & any_named).sum()) * GRID_MS
            continue
        correct = reference[row] & (named == row).any(axis=0)
        wrong = solo[row] & ((named != NO_LABEL) & (named != row)).any(axis=0)
        counts.enrolled_ms += int(reference[row].sum()) * GRID_MS
        counts.correct_ms += int(correct.sum()) * GRID_MS
        counts.enrolled_solo_ms += int(solo[row].sum()) * GRID_MS
        counts.wrong_name_ms += int(wrong.sum()) * GRID_MS
        if first_true(reference[row]) is None:
            continue
        named_after = first_latency_s(reference[row], correct)
        suggested_after = first_latency_s(reference[row], (hinted == row).any(axis=0))
        if named_after is None:
            counts.never_named += 1
        else:
            counts.latencies_s.append(named_after)
        if suggested_after is None:
            counts.never_suggested += 1
        else:
            counts.suggest_latencies_s.append(suggested_after)
    return counts
