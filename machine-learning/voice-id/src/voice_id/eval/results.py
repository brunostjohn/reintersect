from voice_id.constants import DIARIZER_MODEL_ID, EMBEDDER_MODEL_ID
from voice_id.eval.ami import Interval, RefSegment, holdout_speaker
from voice_id.eval.analysis import References, analyze_system
from voice_id.eval.budget import Budget
from voice_id.eval.config import STREAMING_SYSTEMS, EvalPlan, RunOptions, SystemName, plan_for, run_dir
from voice_id.eval.data import load_reference
from voice_id.eval.report import render_markdown
from voice_id.eval.scoring import grid_size, hypothesis_from, meeting_truth
from voice_id.eval.store import enrollment_path, load_arrays, load_json, output_path, save_json
from voice_id.eval.sweep import Enrollment, MeetingCase
from voice_id.eval.systems import SystemOutput


def load_enrollment(run_id: str, series: str) -> Enrollment | None:
    path = enrollment_path(run_id, series)
    if not path.exists():
        return None
    arrays = load_arrays(path)
    return Enrollment(person_ids=arrays["person_ids"].astype(str), embeddings=arrays["embeddings"])


def held_out(reference: list[RefSegment], people: set[str], test_index: int) -> str | None:
    present = sorted(people & {segment.speaker for segment in reference})
    return holdout_speaker(present, test_index)


def build_cases(
    run_id: str, plan: EvalPlan, system: SystemName, references: dict[str, tuple[list[RefSegment], list[Interval]]]
) -> list[MeetingCase]:
    cases = []
    for series in plan.series:
        enrollment = load_enrollment(run_id, series)
        if enrollment is None:
            continue
        people = {str(person) for person in enrollment.person_ids}
        for test_index, meeting in enumerate(plan.test_meetings_of(series)):
            path = output_path(run_id, system, meeting)
            if not path.exists():
                continue
            output = SystemOutput.from_arrays(load_arrays(path))
            reference, uem = references[meeting]
            holdout = held_out(reference, people, test_index)
            enrolled = frozenset(person for person in people if person != holdout)
            truth = meeting_truth(meeting, output.duration_ms, reference, uem, enrolled)
            hypothesis = hypothesis_from(output.segments, grid_size(output.duration_ms))
            cases.append(MeetingCase(truth, hypothesis, output, enrollment, system in STREAMING_SYSTEMS))
    return cases


def score_run(
    run_id: str,
    plan: EvalPlan,
    options: RunOptions,
    created: str,
    budget: dict[str, object],
    notes: list[str],
    steps: list[dict[str, object]],
) -> dict[str, object]:
    references: References = {meeting: load_reference(meeting) for meeting in plan.test_meetings}
    systems: dict[str, dict[str, object]] = {}
    scoring_notes: list[str] = []
    for system in options.systems:
        cases = build_cases(run_id, plan, system, references)
        if cases:
            systems[system] = analyze_system(system, cases, references)
        else:
            scoring_notes.append(f"System {system} has no finished outputs and is not scored.")
    report = {
        "runId": run_id,
        "mode": plan.mode,
        "createdAt": created,
        "testMeetings": plan.test_meetings,
        "options": options.to_json(),
        "models": {"diarizer": DIARIZER_MODEL_ID, "embedder": EMBEDDER_MODEL_ID},
        "budget": budget,
        "runNotes": notes,
        "notes": notes + scoring_notes,
        "steps": steps,
        "systems": systems,
    }
    save_json(run_dir(run_id) / "report.json", report)
    (run_dir(run_id) / "report.md").write_text(render_markdown(report))
    return {
        "runId": run_id,
        "budget": budget,
        "pooled": {name: entry["pooled"] for name, entry in systems.items()},
        "operatingPoints": {name: entry["operatingPoint"] for name, entry in systems.items()},
        "callout": {name: entry["callout"] for name, entry in systems.items()},
    }


def rescore_run(run_id: str) -> dict[str, object]:
    config = load_json(run_dir(run_id) / "config.json")
    report_path = run_dir(run_id) / "report.json"
    previous = load_json(report_path) if report_path.exists() else {}
    return score_run(
        run_id,
        plan_for(config["mode"]),
        RunOptions.from_json(config.get("options")),
        config["createdAt"],
        previous.get("budget") or Budget(limit_usd=0.0).to_json(),
        previous.get("runNotes") or ["Rescored without an orchestrator report; spend is unknown."],
        previous.get("steps") or [],
    )
