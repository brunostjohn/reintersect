from dataclasses import dataclass, field

import numpy as np

from voice_id.chunking import PcmBuffer
from voice_id.constants import (
    DIARIZER_MODEL_ID,
    EMBEDDER_MODEL_ID,
    FRAME_MS,
    SAMPLES_PER_FRAME,
    SAMPLES_PER_MS,
)
from voice_id.embedding_policy import DEFAULT_SCHEDULE, Emission, EmissionSchedule, RollingEmbeddings
from voice_id.masks import clean_speakers, probs_to_masks
from voice_id.models import Models


@dataclass(frozen=True)
class Activity:
    start_frame: int
    masks: np.ndarray

    def to_wire(self) -> dict[str, object]:
        return {
            "type": "activity",
            "startMs": self.start_frame * FRAME_MS,
            "frameMs": FRAME_MS,
            "masks": [int(mask) for mask in self.masks],
        }


@dataclass(frozen=True)
class StepResult:
    activity: Activity | None = None
    emissions: list[Emission] = field(default_factory=list)

    def to_wire(self) -> list[dict[str, object]]:
        head = [] if self.activity is None else [self.activity.to_wire()]
        return head + [emission.to_wire() for emission in self.emissions]


class StreamSession:
    def __init__(self, models: Models, schedule: EmissionSchedule = DEFAULT_SCHEDULE) -> None:
        self._diarizer = models.diarizer
        self._geometry = models.diarizer.geometry
        self._rolling = RollingEmbeddings(models.embedder.embed_windows, schedule)
        self._buffer = PcmBuffer()
        self._cache: object | None = None
        self._step = 0
        self._finished = False

    def ready_message(self) -> dict[str, object]:
        return {
            "type": "ready",
            "diarizer": DIARIZER_MODEL_ID,
            "embedder": EMBEDDER_MODEL_ID,
            "latencyMs": self._geometry.latency_ms,
        }

    @property
    def backlog_ms(self) -> int:
        processed = self._step * self._geometry.step_samples
        return max(0, self._buffer.total_samples - processed) // SAMPLES_PER_MS

    @property
    def has_chunk(self) -> bool:
        return not self._finished and self._buffer.total_samples >= self._geometry.end(self._step)

    def append(self, pcm: bytes) -> None:
        if not self._finished:
            self._buffer.append(pcm)

    def process_chunk(self) -> StepResult:
        end = self._geometry.end(self._step)
        audio = self._buffer.read(self._geometry.start(self._step), end)
        probs, self._cache = self._diarizer.stream_chunk(audio, first=self._step == 0, last=False, cache=self._cache)
        result = self._step_result(probs, at_ms=end // SAMPLES_PER_MS)
        self._step += 1
        self._buffer.discard_before(self._geometry.start(self._step))
        return result

    def finish(self) -> list[StepResult]:
        results: list[StepResult] = []
        while self.has_chunk:
            results.append(self.process_chunk())
        self._finished = True
        total = self._buffer.total_samples
        if self._geometry.remaining_mel_frames(self._step, total) == 0:
            return results
        audio = self._buffer.read(self._geometry.start(self._step), total)
        probs, _ = self._diarizer.stream_chunk(audio, first=self._step == 0, last=True, cache=self._cache)
        return [*results, self._step_result(probs, at_ms=total // SAMPLES_PER_MS)]

    def _step_result(self, probs: np.ndarray, at_ms: int) -> StepResult:
        if len(probs) == 0:
            return StepResult()
        masks = probs_to_masks(probs)
        start_frame = self._step * self._geometry.frames_per_step
        first_sample = start_frame * SAMPLES_PER_FRAME
        length = len(masks) * SAMPLES_PER_FRAME
        audio = self._buffer.read(first_sample, first_sample + length)
        audio = np.pad(audio, (0, length - len(audio)))
        emissions = self._rolling.add_frames(clean_speakers(masks), audio, at_ms)
        return StepResult(Activity(start_frame, masks), emissions)
