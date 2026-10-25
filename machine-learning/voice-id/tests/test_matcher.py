import numpy as np

from voice_id.matcher import (
    EnrolledPerson,
    SessionMatcher,
    Thresholds,
    add_sample,
    assign_offline,
    decide,
    person_score,
)

THRESHOLDS = Thresholds(accept=0.6, margin=0.05)


def unit(*values: float) -> np.ndarray:
    vector = np.zeros(8, dtype=np.float32)
    vector[: len(values)] = values
    return vector / np.linalg.norm(vector)


def angled(cosine: float, axis: int = 0, other: int = 7) -> np.ndarray:
    vector = np.zeros(8, dtype=np.float32)
    vector[axis] = cosine
    vector[other] = np.sqrt(1 - cosine**2)
    return vector


def person(person_id: str, *samples: np.ndarray) -> EnrolledPerson:
    return EnrolledPerson(person_id, np.stack(samples))


def test_person_score_is_max_of_top_three_mean_and_centroid() -> None:
    samples = np.stack([unit(1), unit(1, 1), unit(0, 1), unit(-1)])
    query = unit(1)
    cosines = sorted((samples @ query).tolist(), reverse=True)
    centroid = samples.mean(axis=0) / np.linalg.norm(samples.mean(axis=0))
    expected = max(float(np.mean(cosines[:3])), float(centroid @ query))
    assert np.isclose(person_score(query, samples), expected)


def test_decide_accepts_suggests_and_rejects() -> None:
    alice = person("alice", unit(1))
    bob = person("bob", unit(0, 1))
    assert decide(angled(0.9), [alice, bob], THRESHOLDS).kind == "accept"
    assert decide(angled(0.55), [alice, bob], THRESHOLDS).kind == "suggest"
    assert decide(angled(0.4), [alice, bob], THRESHOLDS).kind == "unknown"
    assert decide(angled(0.9), [], THRESHOLDS).kind == "unknown"


def test_decide_requires_the_margin_over_the_second_person() -> None:
    alice = person("alice", unit(1))
    twin = person("twin", unit(1, 0.05))
    decision = decide(unit(1, 0.02), [alice, twin], THRESHOLDS)
    assert decision.kind == "suggest"
    assert decision.person_id in {"alice", "twin"}


def test_session_locks_after_two_agreeing_accepts() -> None:
    matcher = SessionMatcher([person("alice", unit(1)), person("bob", unit(0, 1))], THRESHOLDS)
    assert matcher.observe(0, unit(1)) == {0: "alice"}
    assert matcher.observe(0, unit(1)) == {}
    assert matcher.observe(0, unit(0, 1)) == {}
    assert matcher.shown(0) == "alice"


def test_session_streak_resets_on_a_non_accept() -> None:
    matcher = SessionMatcher([person("alice", unit(1)), person("bob", unit(0, 1))], THRESHOLDS)
    matcher.observe(0, unit(1))
    assert matcher.observe(0, unit(1, 1)) == {0: None}
    assert matcher.observe(0, unit(0, 1)) == {0: "bob"}


def test_session_gives_each_person_to_one_cluster() -> None:
    matcher = SessionMatcher([person("alice", unit(1)), person("bob", unit(0, 1))], THRESHOLDS)
    assert matcher.observe(1, unit(1)) == {1: "alice"}
    matcher.observe(0, unit(1))
    assert matcher.observe(0, unit(1)) == {1: None}
    assert matcher.observe(1, unit(1)) == {}
    assert matcher.shown(1) is None


def test_assign_offline_gives_contested_person_to_the_best_cluster() -> None:
    people = [person("alice", unit(1)), person("bob", unit(0, 1))]
    labels = assign_offline({0: angled(0.8), 1: angled(0.95), 2: unit(0, 1)}, people, THRESHOLDS)
    assert labels == {0: None, 1: "alice", 2: "bob"}


def test_add_sample_evicts_the_most_redundant_sample() -> None:
    samples = np.stack([unit(1), unit(0, 1), unit(1, 0.01)])
    capped = add_sample(samples, unit(0, 0, 1), cap=3)
    assert len(capped) == 3
    assert np.allclose(capped[0], unit(0, 1))


def test_add_sample_breaks_ties_by_dropping_the_oldest() -> None:
    samples = np.stack([unit(1), unit(1)])
    capped = add_sample(samples, unit(0, 1), cap=2)
    assert np.allclose(capped, np.stack([unit(1), unit(0, 1)]))


def test_add_sample_keeps_everything_under_the_cap() -> None:
    capped = add_sample(np.zeros((0, 8), dtype=np.float32), unit(1), cap=4)
    assert capped.shape == (1, 8)


def test_session_hints_suggestions_and_clears_them_for_locked_people() -> None:
    matcher = SessionMatcher([person("alice", unit(1)), person("bob", unit(0, 1))], THRESHOLDS)
    matcher.observe(1, angled(0.55))
    assert matcher.shown(1) is None
    assert matcher.hinted(1) == "alice"
    matcher.observe(0, unit(1))
    matcher.observe(0, unit(1))
    assert matcher.hinted(0) == "alice"
    assert matcher.hinted(1) is None
    matcher.observe(1, angled(0.55))
    assert matcher.hinted(1) is None
