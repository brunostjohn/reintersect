from dataclasses import dataclass

import numpy as np

from voice_id.audio import pcm16_to_float
from voice_id.constants import BYTES_PER_SAMPLE, PROBS_PER_FRAME


@dataclass(frozen=True)
class ChunkGeometry:
    first_chunk_samples: int
    chunk_samples: int
    step_mel_frames: int
    hop_length: int
    n_fft: int
    latency_ms: int

    @property
    def step_samples(self) -> int:
        return self.step_mel_frames * self.hop_length

    @property
    def frames_per_step(self) -> int:
        return self.step_mel_frames // PROBS_PER_FRAME

    def start(self, step: int) -> int:
        if step == 0:
            return 0
        return step * self.step_samples - self.n_fft // 2

    def end(self, step: int) -> int:
        if step == 0:
            return self.first_chunk_samples
        return self.start(step) + self.chunk_samples

    def remaining_mel_frames(self, step: int, total_samples: int) -> int:
        return max(0, total_samples // self.hop_length - step * self.step_mel_frames)


class PcmBuffer:
    def __init__(self) -> None:
        self._data = bytearray()
        self._offset = 0

    @property
    def total_samples(self) -> int:
        return self._offset + len(self._data) // BYTES_PER_SAMPLE

    def append(self, chunk: bytes) -> None:
        self._data.extend(chunk)

    def read(self, start: int, end: int) -> np.ndarray:
        first = max(start, self._offset) - self._offset
        last = min(end, self.total_samples) - self._offset
        if last <= first:
            return np.zeros(0, dtype=np.float32)
        return pcm16_to_float(bytes(self._data[first * BYTES_PER_SAMPLE : last * BYTES_PER_SAMPLE]))

    def discard_before(self, sample: int) -> None:
        drop = min(max(sample - self._offset, 0), len(self._data) // BYTES_PER_SAMPLE)
        del self._data[: drop * BYTES_PER_SAMPLE]
        self._offset += drop
