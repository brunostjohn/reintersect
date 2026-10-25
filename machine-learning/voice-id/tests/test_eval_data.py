import pytest

from voice_id.eval.ami import (
    RefSegment,
    enrollment_clips,
    holdout_speaker,
    parse_meetings_xml,
    parse_rttm,
    parse_uem,
    sole_speaker_spans,
    split_span_ms,
)
from voice_id.eval.budget import Budget, BudgetExceeded
from voice_id.eval.config import ACCEPT_GRID, RunOptions, plan_for

MEETINGS_XML = b"""<?xml version="1.0" encoding="ISO-8859-1" standalone="yes"?>
<nite:root nite:id="meet.00" xmlns:nite="http://nite.sourceforge.net/">
   <meeting nite:id="meet_51" type="scenario" observation="ES2004c">
      <speaker nite:id="ES2004c_2" channel="1" nxt_agent="B" global_name="FEE013" role="PM"/>
      <speaker nite:id="ES2004c_1" channel="0" nxt_agent="A" global_name="MEO015" role="UI"/>
   </meeting>
   <meeting nite:id="meet_176" type="nonscenario" observation="EN2002a">
      <speaker nite:id="EN2002a_1" nxt_agent="B" global_name="FEO070" channel="1"/>
   </meeting>
</nite:root>
"""


def test_parsers_read_the_pyannote_and_nxt_formats() -> None:
    rttm = (
        "SPEAKER ES2004c 1 0.02 2.01 <NA> <NA> FEE013 <NA> <NA>\n"
        "SPEAKER ES2004c 1 17.57 1.56 <NA> <NA> FEE016 <NA> <NA>\n"
    )
    assert parse_rttm(rttm) == [RefSegment(0.02, 2.03, "FEE013"), RefSegment(17.57, 19.13, "FEE016")]
    assert parse_uem("ES2004c 1 0.000 2334.368000\n") == [(0.0, 2334.368)]
    assert parse_meetings_xml(MEETINGS_XML) == {"ES2004c": {"FEE013": 1, "MEO015": 0}, "EN2002a": {"FEO070": 1}}


def test_sole_speaker_spans_remove_overlap_with_anyone_else() -> None:
    segments = [RefSegment(0, 10, "a"), RefSegment(4, 6, "b"), RefSegment(9, 12, "c"), RefSegment(20, 25, "a")]
    assert sole_speaker_spans(segments, "a") == [(0, 4), (6, 9), (20, 25)]


def test_split_span_drops_short_tails() -> None:
    assert split_span_ms(0, 23_000, 3_000, 10_000) == [(0, 10_000), (10_000, 20_000), (20_000, 23_000)]
    assert split_span_ms(0, 12_000, 3_000, 10_000) == [(0, 10_000)]


def test_enrollment_clips_stop_at_the_budget_across_meetings() -> None:
    spans = [("ES2004a", [(0.0, 25.0), (30.0, 31.0)]), ("ES2004b", [(0.0, 50.0)])]
    clips = enrollment_clips(spans, "FEE013", budget_ms=60_000)
    assert [(clip.meeting, clip.start_ms, clip.end_ms) for clip in clips] == [
        ("ES2004a", 0, 10_000),
        ("ES2004a", 10_000, 20_000),
        ("ES2004a", 20_000, 25_000),
        ("ES2004b", 0, 10_000),
        ("ES2004b", 10_000, 20_000),
        ("ES2004b", 20_000, 30_000),
        ("ES2004b", 30_000, 35_000),
    ]
    assert sum(clip.end_ms - clip.start_ms for clip in clips) == 60_000


def test_holdout_rotates_through_sorted_speakers() -> None:
    assert holdout_speaker(["d", "b", "a"], 0) == "a"
    assert holdout_speaker(["d", "b", "a"], 1) == "b"
    assert holdout_speaker([], 0) is None


def test_plans_and_grid() -> None:
    assert plan_for("smoke").test_meetings == ["ES2004c", "ES2004d"]
    assert plan_for("smoke").meetings == ["ES2004a", "ES2004b", "ES2004c", "ES2004d"]
    assert len(plan_for("full").test_meetings) == 12
    assert ACCEPT_GRID[0] == 0.45 and ACCEPT_GRID[-1] == 0.8 and len(ACCEPT_GRID) == 15


def test_budget_requires_and_charges() -> None:
    budget = Budget(limit_usd=1.0)
    budget.charge_gpu(3_600)
    assert round(budget.spent_usd, 2) == 0.8
    granted = budget.reserve_deepgram(3_600)
    assert round(granted) == round(0.2 / 0.41 * 3_600)
    with pytest.raises(BudgetExceeded):
        budget.require(0.01, "anything more")
    with pytest.raises(BudgetExceeded):
        budget.charge_gpu(3_600)
    assert budget.aborted_reason is not None


def test_run_options_round_trip_and_default_to_everything() -> None:
    options = RunOptions(enroll_channel="room", emission="fast", systems=("A",))
    assert RunOptions.from_json(options.to_json()) == options
    assert RunOptions.from_json(None) == RunOptions()
    assert RunOptions().systems == ("A", "B", "C")
    assert plan_for("smoke").enrollment_meetings == ["ES2004a", "ES2004b"]
