from pathlib import Path

import pytest

from voice_id.eval import pipeline
from voice_id.eval.config import RunOptions

MEETING_MS = 2_300_000


class FakeCall:
    def __init__(self, meeting: str, seconds: float) -> None:
        self.meeting = meeting
        self.seconds = seconds

    def get(self) -> dict[str, object]:
        return {"meeting": self.meeting, "audioSeconds": self.seconds, "truncated": False}

    def cancel(self) -> None:
        raise AssertionError("nothing should be cancelled")


class FakeRemote:
    def __init__(self) -> None:
        self.calls: list[tuple[object, ...]] = []

    def prepare(self, meetings: list[str], array_meetings: list[str], headset_meetings: list[str]) -> dict:
        self.calls.append(("prepare", tuple(array_meetings), tuple(headset_meetings)))
        return {meeting: {"durationMs": MEETING_MS} for meeting in meetings}

    def enroll(self, run_id: str, series: str, meetings: list[str], source: str) -> dict[str, object]:
        self.calls.append(("enroll", series, source))
        return {"series": series}

    def run_system(self, run_id: str, system: str, meeting: str, emission: str) -> dict[str, object]:
        self.calls.append(("system", system, meeting, emission))
        return {"system": system}

    def start_deepgram(self, run_id: str, meeting: str, max_audio_s: float) -> FakeCall:
        self.calls.append(("deepgram", meeting))
        return FakeCall(meeting, max_audio_s)

    def commit(self) -> None: ...

    def reload(self) -> None: ...


@pytest.fixture
def sandbox(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(pipeline, "run_dir", lambda run_id: tmp_path / "runs" / run_id)
    monkeypatch.setattr(pipeline, "enrollment_path", lambda run_id, series: tmp_path / "runs" / run_id / series)
    monkeypatch.setattr(pipeline, "enrollment_cache_path", lambda series, channel: tmp_path / f"{series}-{channel}")
    monkeypatch.setattr(pipeline, "score_run", lambda *args: {"notes": args[5], "steps": args[6], "budget": args[4]})
    return tmp_path


def test_system_filter_runs_only_streaming_with_the_chosen_schedule(sandbox: Path) -> None:
    remote = FakeRemote()
    options = RunOptions(enroll_channel="room", emission="fast", systems=("A",))
    summary = pipeline.orchestrate("run", "smoke", 1.0, options, remote)
    assert remote.calls == [
        ("prepare", ("ES2004c", "ES2004d", "ES2004a", "ES2004b"), ()),
        ("enroll", "ES2004", "room"),
        ("system", "A", "ES2004c", "fast"),
        ("system", "A", "ES2004d", "fast"),
    ]
    assert summary["budget"]["deepgramAudioSeconds"] == 0.0
    assert not any("Budget watchdog" in note for note in summary["notes"])


def test_cached_enrollment_is_copied_without_a_gpu_call(sandbox: Path) -> None:
    (sandbox / "ES2004-room").write_bytes(b"cached")
    remote = FakeRemote()
    summary = pipeline.orchestrate("run", "smoke", 1.0, RunOptions("room", "default", ("A",)), remote)
    assert ("enroll", "ES2004", "room") not in remote.calls
    assert (sandbox / "runs" / "run" / "ES2004").read_bytes() == b"cached"
    assert summary["steps"][0] == {"series": "ES2004", "source": "room", "cached": True}


def test_headset_runs_keep_deepgram_and_all_systems(sandbox: Path) -> None:
    remote = FakeRemote()
    pipeline.orchestrate("run", "smoke", 3.0, RunOptions(), remote)
    assert remote.calls[0] == ("prepare", ("ES2004c", "ES2004d"), ("ES2004a", "ES2004b"))
    assert [call[0] for call in remote.calls].count("deepgram") == 2
    assert {call[1] for call in remote.calls if call[0] == "system"} == {"A", "B", "C"}


def test_budget_blocks_a_plan_that_cannot_fit(sandbox: Path) -> None:
    remote = FakeRemote()
    summary = pipeline.orchestrate("run", "smoke", 0.05, RunOptions("room", "fast", ("A",)), remote)
    assert [call[0] for call in remote.calls] == ["prepare"]
    assert any("Budget watchdog" in note for note in summary["notes"])
