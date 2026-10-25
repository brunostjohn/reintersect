from dataclasses import dataclass
from typing import Final, Literal, TypeAlias

import numpy as np

from voice_id.embedding_policy import normalize

SUGGEST_GAP: Final = 0.1
TOP_SAMPLES: Final = 3
LOCK_AFTER_ACCEPTS: Final = 2
NO_SECOND_SCORE: Final = -1.0
TIE_TOLERANCE: Final = 1e-9

DecisionKind: TypeAlias = Literal["accept", "suggest", "unknown"]


@dataclass(frozen=True)
class Thresholds:
    accept: float
    margin: float

    @property
    def suggest(self) -> float:
        return self.accept - SUGGEST_GAP


@dataclass(frozen=True)
class EnrolledPerson:
    person_id: str
    samples: np.ndarray


@dataclass(frozen=True)
class Decision:
    kind: DecisionKind
    person_id: str | None
    score: float
    second: float


def person_score(query: np.ndarray, samples: np.ndarray) -> float:
    cosines = normalize(samples) @ normalize(query)
    top_mean = float(np.sort(cosines)[::-1][:TOP_SAMPLES].mean())
    centroid = float(normalize(normalize(samples).mean(axis=0)) @ normalize(query))
    return max(top_mean, centroid)


def decide(query: np.ndarray, persons: list[EnrolledPerson], thresholds: Thresholds) -> Decision:
    if not persons:
        return Decision("unknown", None, NO_SECOND_SCORE, NO_SECOND_SCORE)
    ranked = sorted(
        ((person_score(query, person.samples), person.person_id) for person in persons),
        key=lambda item: (-item[0], item[1]),
    )
    best_score, best_id = ranked[0]
    second = ranked[1][0] if len(ranked) > 1 else NO_SECOND_SCORE
    if best_score >= thresholds.accept and best_score - second >= thresholds.margin:
        return Decision("accept", best_id, best_score, second)
    if best_score >= thresholds.suggest:
        return Decision("suggest", best_id, best_score, second)
    return Decision("unknown", None, best_score, second)


@dataclass
class ClusterState:
    locked: str | None = None
    streak_person: str | None = None
    streak: int = 0
    shown: str | None = None
    hinted: str | None = None


class SessionMatcher:
    def __init__(
        self, persons: list[EnrolledPerson], thresholds: Thresholds, lock_after: int = LOCK_AFTER_ACCEPTS
    ) -> None:
        self._persons = persons
        self._thresholds = thresholds
        self._lock_after = lock_after
        self._clusters: dict[int, ClusterState] = {}

    def observe(self, cluster: int, query: np.ndarray) -> dict[int, str | None]:
        state = self._clusters.setdefault(cluster, ClusterState())
        if state.locked is not None:
            return {}
        decision = decide(query, self._persons, self._thresholds)
        taken = decision.person_id in self._locked_people(excluding=cluster)
        previous = state.shown
        state.hinted = None if taken else decision.person_id
        if decision.kind != "accept" or taken:
            state.streak_person, state.streak, state.shown = None, 0, None
            return {} if previous is None else {cluster: None}
        state.streak = state.streak + 1 if state.streak_person == decision.person_id else 1
        state.streak_person = decision.person_id
        state.shown = decision.person_id
        changes: dict[int, str | None] = {} if previous == state.shown else {cluster: state.shown}
        if state.streak >= self._lock_after:
            state.locked = decision.person_id
            changes.update(self._release_duplicates(cluster, decision.person_id))
        return changes

    def shown(self, cluster: int) -> str | None:
        state = self._clusters.get(cluster)
        return None if state is None else state.shown

    def hinted(self, cluster: int) -> str | None:
        state = self._clusters.get(cluster)
        return None if state is None else state.hinted

    def locked(self, cluster: int) -> str | None:
        state = self._clusters.get(cluster)
        return None if state is None else state.locked

    def _locked_people(self, excluding: int) -> set[str]:
        return {
            state.locked
            for cluster, state in self._clusters.items()
            if cluster != excluding and state.locked is not None
        }

    def _release_duplicates(self, owner: int, person_id: str) -> dict[int, str | None]:
        released: dict[int, str | None] = {}
        for cluster, state in self._clusters.items():
            if cluster == owner or state.locked is not None:
                continue
            if state.hinted == person_id:
                state.hinted = None
            if state.shown == person_id:
                state.streak_person, state.streak, state.shown = None, 0, None
                released[cluster] = None
        return released


def assign_offline(
    queries: dict[int, np.ndarray],
    persons: list[EnrolledPerson],
    thresholds: Thresholds,
) -> dict[int, str | None]:
    decisions = {cluster: decide(query, persons, thresholds) for cluster, query in queries.items()}
    accepted = sorted(
        (cluster for cluster, decision in decisions.items() if decision.kind == "accept"),
        key=lambda cluster: (-decisions[cluster].score, cluster),
    )
    labels: dict[int, str | None] = dict.fromkeys(queries)
    taken: set[str] = set()
    for cluster in accepted:
        person_id = decisions[cluster].person_id
        if person_id is not None and person_id not in taken:
            labels[cluster] = person_id
            taken.add(person_id)
    return labels


def add_sample(samples: np.ndarray, sample: np.ndarray, cap: int) -> np.ndarray:
    stacked = np.vstack([samples.reshape(-1, sample.shape[-1]), sample[None, :]])
    if len(stacked) <= cap:
        return stacked
    unit = normalize(stacked)
    similarity = unit @ unit.T
    np.fill_diagonal(similarity, -np.inf)
    redundancy = similarity.max(axis=1)
    drop = int(np.flatnonzero(redundancy >= redundancy.max() - TIE_TOLERANCE)[0])
    return np.delete(stacked, drop, axis=0)
