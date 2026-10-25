import wave
from pathlib import Path

import numpy as np
import pytest

from voice_id.audio import (
    BadAudioError,
    energy_vad,
    float_to_pcm16,
    pcm16_to_float,
    read_wav,
    voiced_ms,
    voiced_samples,
)
from voice_id.chunking import ChunkGeometry, PcmBuffer

LOW_LATENCY = ChunkGeometry(
    first_chunk_samples=(104 - 1) * 160 + 400 // 2,
    chunk_samples=104 * 160 + 400,
    step_mel_frames=72,
    hop_length=160,
    n_fft=512,
    latency_ms=1040,
)


def tone(seconds: float, amplitude: float) -> np.ndarray:
    time = np.arange(round(seconds * 16_000)) / 16_000
    return (amplitude * np.sin(2 * np.pi * 220 * time)).astype(np.float32)


def test_pcm16_round_trip_is_lossless() -> None:
    samples = np.asarray([-32768, -1, 0, 1, 32767], dtype="<i2").tobytes()
    assert float_to_pcm16(pcm16_to_float(samples)) == samples


def test_pcm16_rejects_odd_length() -> None:
    with pytest.raises(BadAudioError):
        pcm16_to_float(b"\x00\x01\x02")


def test_energy_vad_counts_only_the_loud_part() -> None:
    audio = np.concatenate([np.zeros(16_000, dtype=np.float32), tone(1.5, 0.3), np.zeros(8_000, dtype=np.float32)])
    voiced = energy_vad(audio)
    assert abs(voiced_ms(voiced) - 1_500) <= 60
    assert abs(len(voiced_samples(audio, voiced)) - 24_000) <= 960


def test_read_wav_reads_native_pcm(tmp_path: Path) -> None:
    path = tmp_path / "clip.wav"
    samples = float_to_pcm16(tone(0.25, 0.5))
    with wave.open(str(path), "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(16_000)
        writer.writeframes(samples)
    assert float_to_pcm16(read_wav(path)) == samples


def test_low_latency_geometry_matches_the_processor_formulas() -> None:
    assert LOW_LATENCY.first_chunk_samples == 16_680
    assert LOW_LATENCY.chunk_samples == 17_040
    assert LOW_LATENCY.frames_per_step == 9
    assert (LOW_LATENCY.start(0), LOW_LATENCY.end(0)) == (0, 16_680)
    assert (LOW_LATENCY.start(1), LOW_LATENCY.end(1)) == (11_264, 28_304)
    assert LOW_LATENCY.start(2) == 22_784
    assert LOW_LATENCY.remaining_mel_frames(2, 30_000) == 187 - 144


def test_pcm_buffer_keeps_absolute_offsets_and_odd_bytes() -> None:
    buffer = PcmBuffer()
    data = np.arange(100, dtype="<i2").tobytes()
    buffer.append(data[:51])
    assert buffer.total_samples == 25
    buffer.append(data[51:])
    assert buffer.total_samples == 100
    buffer.discard_before(40)
    assert buffer.total_samples == 100
    assert float_to_pcm16(buffer.read(40, 43)) == np.asarray([40, 41, 42], dtype="<i2").tobytes()
    assert len(buffer.read(10, 45)) == 5
    assert len(buffer.read(95, 200)) == 5
