import shutil
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Final, Protocol, TypeVar

from voice_id.eval.budget import Budget, BudgetExceeded, deepgram_usd, gpu_usd
from voice_id.eval.config import (
    DEEPGRAM_PACING,
    GPU_COLD_START_S,
    GPU_IDLE_TAIL_S,
    GPU_SECONDS_PER_AUDIO_SECOND,
    GPU_SECONDS_PER_ENROLLMENT,
    EnrollChannel,
    EvalPlan,
    Mode,
    RunOptions,
    SystemName,
    plan_for,
    run_dir,
)
from voice_id.eval.results import score_run
from voice_id.eval.store import enrollment_cache_path, enrollment_path, save_json

TRAINING_OVERLAP_SERIES: Final = frozenset({"ES2014", "TS3007"})

T = TypeVar("T")


class PendingCall(Protocol):
    def get(self) -> dict[str, object]: ...

    def cancel(self) -> None: ...


class Remote(Protocol):
    def prepare(
        self, meetings: list[str], array_meetings: list[str], headset_meetings: list[str]
    ) -> dict[str, dict[str, object]]: ...

    def enroll(self, run_id: str, series: str, meetings: list[str], source: EnrollChannel) -> dict[str, object]: ...

    def run_system(self, run_id: str, system: SystemName, meeting: str, emission: str) -> dict[str, object]: ...

    def start_deepgram(self, run_id: str, meeting: str, max_audio_s: float) -> PendingCall: ...

    def commit(self) -> None: ...

    def reload(self) -> None: ...


def audio_seconds(manifest: dict[str, dict[str, object]], meeting: str) -> float:
    return float(manifest[meeting]["durationMs"]) / 1000


def uncached_series(plan: EvalPlan, options: RunOptions) -> list[str]:
    return [series for series in plan.series if not enrollment_cache_path(series, options.enroll_channel).exists()]


def estimate_usd(plan: EvalPlan, manifest: dict[str, dict[str, object]], options: RunOptions) -> float:
    test_seconds = sum(audio_seconds(manifest, meeting) for meeting in plan.test_meetings)
    gpu_seconds = (
        GPU_COLD_START_S
        + GPU_IDLE_TAIL_S
        + GPU_SECONDS_PER_ENROLLMENT * len(uncached_series(plan, options))
        + test_seconds * sum(GPU_SECONDS_PER_AUDIO_SECOND[system] for system in options.systems)
    )
    deepgram_seconds = test_seconds if "C" in options.systems else 0.0
    return gpu_usd(gpu_seconds) + deepgram_usd(deepgram_seconds)


def source_meetings(plan: EvalPlan, options: RunOptions) -> tuple[list[str], list[str]]:
    enrollment = plan.enrollment_meetings
    if options.enroll_channel == "room":
        return plan.test_meetings + enrollment, []
    return plan.test_meetings, enrollment


def enrollment_note(options: RunOptions) -> str:
    source = (
        "the single distant mic (Array1-01)"
        if options.enroll_channel == "room"
        else "each speaker's headset (Headset-N)"
    )
    return (
        f"Enrollment uses {source} in meetings a and b; tests use the single distant mic (Array1-01) of meetings "
        f"c and d. System A uses the {options.emission} emission schedule; systems run: {', '.join(options.systems)}."
    )


def base_notes(plan: EvalPlan, options: RunOptions) -> list[str]:
    notes = [
        enrollment_note(options),
        "References are pyannote AMI-diarization-setup only_words RTTMs, not the forced-alignment RTTMs behind "
        "the Nemotron model card, so DER is not directly comparable with the card.",
        f"Deepgram audio is streamed at {DEEPGRAM_PACING:g}x real time; result availability is converted back to "
        "real-time audio ms (result end plus the send lead divided by the pacing).",
        "The budget watchdog checks between remote calls; a call that is already running finishes before a stop.",
    ]
    overlap = sorted(TRAINING_OVERLAP_SERIES & set(plan.series))
    if overlap:
        notes.append(
            f"{', '.join(overlap)} sit in pyannote's AMI train split, which the Nemotron card lists as training "
            "data, so systems A and B are optimistic on those series."
        )
    return notes


def timed(budget: Budget, call: Callable[..., T], *args: object) -> T:
    started = time.monotonic()
    try:
        return call(*args)
    finally:
        budget.charge_gpu(time.monotonic() - started)


def enroll_all(
    run_id: str, plan: EvalPlan, options: RunOptions, budget: Budget, remote: Remote
) -> list[dict[str, object]]:
    steps: list[dict[str, object]] = []
    remote.reload()
    for series in plan.series:
        cached = enrollment_cache_path(series, options.enroll_channel)
        if cached.exists():
            enrollment_path(run_id, series).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(cached, enrollment_path(run_id, series))
            steps.append({"series": series, "source": options.enroll_channel, "cached": True})
            continue
        budget.require(gpu_usd(GPU_SECONDS_PER_ENROLLMENT), f"Enrollment for {series}")
        meetings = plan.enroll_meetings(series)
        steps.append(timed(budget, remote.enroll, run_id, series, meetings, options.enroll_channel))
    remote.commit()
    return steps


def run_gpu_steps(
    run_id: str,
    plan: EvalPlan,
    manifest: dict[str, dict[str, object]],
    options: RunOptions,
    budget: Budget,
    remote: Remote,
) -> list[dict[str, object]]:
    steps = enroll_all(run_id, plan, options, budget, remote)
    for meeting in plan.test_meetings:
        for system in [system for system in ("A", "B") if system in options.systems]:
            rate = GPU_SECONDS_PER_AUDIO_SECOND[system]
            budget.require(gpu_usd(audio_seconds(manifest, meeting) * rate), f"System {system} on {meeting}")
            steps.append(timed(budget, remote.run_system, run_id, system, meeting, options.emission))
    return steps


def finish_deepgram(
    run_id: str,
    pending: dict[str, PendingCall],
    manifest: dict[str, dict[str, object]],
    budget: Budget,
    remote: Remote,
    notes: list[str],
) -> list[dict[str, object]]:
    steps: list[dict[str, object]] = []
    for meeting in list(pending):
        result = pending.pop(meeting).get()
        budget.charge_deepgram(float(result["audioSeconds"]))
        steps.append(result)
        if result["truncated"]:
            notes.append(
                f"Deepgram audio for {meeting} was cut at {float(result['audioSeconds']):.0f} s by the budget."
            )
        rate = GPU_SECONDS_PER_AUDIO_SECOND["C"]
        budget.require(gpu_usd(audio_seconds(manifest, meeting) * rate), f"System C on {meeting}")
        steps.append(timed(budget, remote.run_system, run_id, "C", meeting, "default"))
    return steps


def orchestrate(run_id: str, mode: Mode, budget_usd: float, options: RunOptions, remote: Remote) -> dict[str, object]:
    plan = plan_for(mode)
    budget = Budget(budget_usd)
    notes = base_notes(plan, options)
    manifest = remote.prepare(plan.meetings, *source_meetings(plan, options))
    created = datetime.now(UTC).isoformat()
    config = {
        "runId": run_id,
        "mode": mode,
        "createdAt": created,
        "options": options.to_json(),
        "manifest": manifest,
    }
    save_json(run_dir(run_id) / "config.json", config)
    remote.commit()
    steps: list[dict[str, object]] = []
    pending: dict[str, PendingCall] = {}
    try:
        estimate = estimate_usd(plan, manifest, options)
        notes.append(f"Estimated spend before the run: ${estimate:.2f}.")
        budget.require(estimate, "The whole plan")
        if "C" in options.systems:
            for meeting in plan.test_meetings:
                granted = budget.reserve_deepgram(audio_seconds(manifest, meeting))
                pending[meeting] = remote.start_deepgram(run_id, meeting, granted)
        steps += run_gpu_steps(run_id, plan, manifest, options, budget, remote)
        steps += finish_deepgram(run_id, pending, manifest, budget, remote, notes)
    except BudgetExceeded as error:
        notes.append(f"Budget watchdog stopped the run: {error}.")
        for call in pending.values():
            call.cancel()
    finally:
        budget.gpu_seconds += GPU_IDLE_TAIL_S
        budget.deepgram_audio_seconds = max(budget.deepgram_audio_seconds, budget.reserved_deepgram_seconds)
    remote.reload()
    summary = score_run(run_id, plan, options, created, budget.to_json(), notes, steps)
    remote.commit()
    return summary
