from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Final, Literal, TypeAlias

from voice_id.constants import EVAL_MOUNT
from voice_id.embedding_policy import SCHEDULES, ScheduleName

Mode: TypeAlias = Literal["smoke", "full"]
SystemName: TypeAlias = Literal["A", "B", "C"]
EnrollChannel: TypeAlias = Literal["headset", "room"]

ENROLL_CHANNELS: Final[tuple[EnrollChannel, ...]] = ("headset", "room")
EMISSION_SCHEDULES: Final[tuple[ScheduleName, ...]] = tuple(SCHEDULES)

SMOKE_SERIES: Final = ("ES2004",)
FULL_SERIES: Final = ("ES2004", "ES2014", "IS1009", "TS3003", "TS3007", "EN2002")
ENROLL_SUFFIXES: Final = ("a", "b")
TEST_SUFFIXES: Final = ("c", "d")

SMOKE_BUDGET_USD: Final = 3.0
FULL_BUDGET_USD: Final = 10.0
L4_USD_PER_HOUR: Final = 0.80
DEEPGRAM_USD_PER_AUDIO_HOUR: Final = 0.41

ENROLL_MAX_MS: Final = 60_000
DEEPGRAM_PACING: Final = 1.0
DEEPGRAM_CHUNK_MS: Final = 100
DEEPGRAM_MERGE_GAP_S: Final = 0.3

NIST_COLLARS_S: Final = (0.0, 0.25)
ACCEPT_GRID: Final = tuple(round(0.45 + 0.025 * step, 3) for step in range(15))
MARGIN_GRID: Final = (0.03, 0.05, 0.08, 0.12)
CAP_GRID: Final = (4, 8, 16, 24)
MAX_FALSE_ACCEPT: Final = 0.02
CALLOUT_ACCEPT: Final = 0.6
LOCK_EXPERIMENT_ACCEPTS: Final = (0.6, 0.65)
LOCK_EXPERIMENT_VALUES: Final = (1, 2)

SYSTEMS: Final[tuple[SystemName, ...]] = ("A", "B", "C")
STREAMING_SYSTEMS: Final[frozenset[SystemName]] = frozenset({"A", "C"})
SYSTEM_LABELS: Final[dict[SystemName, str]] = {
    "A": "Nemotron streaming (low_latency) + WeSpeaker",
    "B": "Nemotron offline (30.4 s buffer) + WeSpeaker",
    "C": "Deepgram nova-3 diarize=true + WeSpeaker",
}

GPU_SECONDS_PER_AUDIO_SECOND: Final[dict[SystemName, float]] = {"A": 0.08, "B": 0.03, "C": 0.03}
GPU_SECONDS_PER_ENROLLMENT: Final = 90.0
GPU_COLD_START_S: Final = 120.0
GPU_IDLE_TAIL_S: Final = 60

DATA_DIR: Final = Path(EVAL_MOUNT) / "data" / "ami"
RUNS_DIR: Final = Path(EVAL_MOUNT) / "runs"
RUNS_PREFIX: Final = "runs"
ENROLL_CACHE_DIR: Final = Path(EVAL_MOUNT) / "cache" / "enroll"


@dataclass(frozen=True)
class RunOptions:
    enroll_channel: EnrollChannel = "headset"
    emission: ScheduleName = "default"
    systems: tuple[SystemName, ...] = SYSTEMS

    def to_json(self) -> dict[str, object]:
        return {"enrollChannel": self.enroll_channel, "emission": self.emission, "systems": list(self.systems)}

    @classmethod
    def from_json(cls, data: dict[str, object] | None) -> "RunOptions":
        if not data:
            return cls()
        systems = tuple(system for system in SYSTEMS if system in data["systems"])
        return cls(enroll_channel=data["enrollChannel"], emission=data["emission"], systems=systems)


@dataclass(frozen=True)
class EvalPlan:
    mode: Mode
    series: tuple[str, ...]

    def enroll_meetings(self, series: str) -> list[str]:
        return [f"{series}{suffix}" for suffix in ENROLL_SUFFIXES]

    def test_meetings_of(self, series: str) -> list[str]:
        return [f"{series}{suffix}" for suffix in TEST_SUFFIXES]

    @property
    def test_meetings(self) -> list[str]:
        return [meeting for series in self.series for meeting in self.test_meetings_of(series)]

    @property
    def enrollment_meetings(self) -> list[str]:
        return [meeting for series in self.series for meeting in self.enroll_meetings(series)]

    @property
    def meetings(self) -> list[str]:
        return [
            meeting
            for series in self.series
            for meeting in self.enroll_meetings(series) + self.test_meetings_of(series)
        ]


def plan_for(mode: Mode) -> EvalPlan:
    return EvalPlan(mode=mode, series=SMOKE_SERIES if mode == "smoke" else FULL_SERIES)


def default_budget_usd(mode: Mode) -> float:
    return SMOKE_BUDGET_USD if mode == "smoke" else FULL_BUDGET_USD


def new_run_id(mode: Mode, now: datetime) -> str:
    return f"{now:%Y%m%d-%H%M%S}-{mode}"


def series_of(meeting: str) -> str:
    return meeting[:-1]


def run_dir(run_id: str) -> Path:
    return RUNS_DIR / run_id
