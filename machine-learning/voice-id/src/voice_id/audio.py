import subprocess
import wave
from pathlib import Path
from typing import Final

import numpy as np

from voice_id.constants import BYTES_PER_SAMPLE, SAMPLE_RATE, SAMPLES_PER_MS

PCM16_SCALE: Final = 32_768.0
VAD_FRAME_MS: Final = 30
VAD_ABS_FLOOR_DB: Final = -55.0
VAD_RANGE_DB: Final = 30.0
VAD_PEAK_PERCENTILE: Final = 95.0


class BadAudioError(ValueError):
    pass


def pcm16_to_float(data: bytes) -> np.ndarray:
    if len(data) % BYTES_PER_SAMPLE:
        raise BadAudioError("PCM16 audio must have an even number of bytes")
    return np.frombuffer(data, dtype="<i2").astype(np.float32) / PCM16_SCALE


def float_to_pcm16(samples: np.ndarray) -> bytes:
    clipped = np.clip(samples, -1.0, 32_767 / PCM16_SCALE)
    return (clipped * PCM16_SCALE).astype("<i2").tobytes()


def duration_ms(samples: np.ndarray) -> int:
    return round(len(samples) / SAMPLES_PER_MS)


def energy_vad(samples: np.ndarray) -> np.ndarray:
    frame = VAD_FRAME_MS * SAMPLES_PER_MS
    count = len(samples) // frame
    if count == 0:
        return np.zeros(0, dtype=bool)
    frames = samples[: count * frame].astype(np.float64).reshape(count, frame)
    decibels = 20.0 * np.log10(np.sqrt(np.mean(frames**2, axis=1)) + 1e-10)
    peak = float(np.percentile(decibels, VAD_PEAK_PERCENTILE))
    return decibels >= max(VAD_ABS_FLOOR_DB, peak - VAD_RANGE_DB)


def voiced_ms(voiced: np.ndarray) -> int:
    return int(voiced.sum()) * VAD_FRAME_MS


def voiced_samples(samples: np.ndarray, voiced: np.ndarray) -> np.ndarray:
    keep = np.repeat(voiced, VAD_FRAME_MS * SAMPLES_PER_MS)
    return samples[: len(keep)][keep]


def decode_file(path: Path, max_ms: int | None = None) -> np.ndarray:
    limit = [] if max_ms is None else ["-t", str(max_ms / 1000 + 1)]
    command = [
        "ffmpeg",
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(path),
        *limit,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "-f",
        "s16le",
        "-acodec",
        "pcm_s16le",
        "pipe:1",
    ]
    result = subprocess.run(command, capture_output=True, check=False)
    if result.returncode != 0 or len(result.stdout) < BYTES_PER_SAMPLE:
        raise BadAudioError("The audio could not be decoded")
    usable = len(result.stdout) - len(result.stdout) % BYTES_PER_SAMPLE
    if max_ms is not None and usable // BYTES_PER_SAMPLE > max_ms * SAMPLES_PER_MS:
        raise BadAudioError(f"The audio is longer than {max_ms / 3_600_000:g} hours")
    return pcm16_to_float(result.stdout[:usable])


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as reader:
        is_native = (
            reader.getframerate() == SAMPLE_RATE
            and reader.getnchannels() == 1
            and reader.getsampwidth() == BYTES_PER_SAMPLE
        )
        if is_native:
            return pcm16_to_float(reader.readframes(reader.getnframes()))
    return decode_file(path)
