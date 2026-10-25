import asyncio
import json
import math
from dataclasses import dataclass, field
from typing import Final
from urllib.parse import urlencode

import numpy as np

from voice_id.constants import BYTES_PER_SAMPLE, FRAME_MS, SAMPLE_RATE, SAMPLES_PER_MS
from voice_id.masks import NO_SPEAKER

LISTEN_URL: Final = "wss://api.deepgram.com/v1/listen"
LISTEN_QUERY: Final = {
    "model": "nova-3",
    "diarize": "true",
    "interim_results": "false",
    "smart_format": "true",
    "encoding": "linear16",
    "sample_rate": str(SAMPLE_RATE),
    "channels": "1",
}
BYTES_PER_MS: Final = SAMPLES_PER_MS * BYTES_PER_SAMPLE


@dataclass(frozen=True)
class Word:
    start_s: float
    end_s: float
    speaker: int
    available_ms: int


@dataclass(frozen=True)
class DeepgramResult:
    words: list[Word]
    audio_seconds: float
    truncated: bool


@dataclass
class Cursor:
    sent_ms: int = 0
    words: list[Word] = field(default_factory=list)


def listen_url() -> str:
    return f"{LISTEN_URL}?{urlencode(LISTEN_QUERY)}"


def availability_ms(result_end_ms: float, sent_ms: int, pacing: float) -> int:
    return round(result_end_ms + max(0.0, sent_ms - result_end_ms) / pacing)


def parse_results(message: dict[str, object], sent_ms: int, pacing: float) -> list[Word]:
    if message.get("type") != "Results" or not message.get("is_final"):
        return []
    channel = message.get("channel")
    alternatives = channel.get("alternatives", []) if isinstance(channel, dict) else []
    if not alternatives:
        return []
    end_ms = (float(message.get("start", 0.0)) + float(message.get("duration", 0.0))) * 1000.0
    available = availability_ms(end_ms, sent_ms, pacing)
    return [
        Word(float(word["start"]), float(word["end"]), int(word.get("speaker", 0)), available)
        for word in alternatives[0].get("words", [])
    ]


def word_segments(words: list[Word], merge_gap_s: float) -> list[tuple[float, float, int]]:
    segments: list[tuple[float, float, int]] = []
    for speaker in sorted({word.speaker for word in words}):
        spans = sorted((word.start_s, word.end_s) for word in words if word.speaker == speaker)
        merged: list[tuple[float, float]] = []
        for start, end in spans:
            if merged and start - merged[-1][1] <= merge_gap_s:
                merged[-1] = (merged[-1][0], max(merged[-1][1], end))
            else:
                merged.append((start, end))
        segments.extend((start, end, speaker) for start, end in merged)
    return sorted(segments)


def word_frames(words: list[Word], frame_count: int) -> tuple[np.ndarray, np.ndarray]:
    active: dict[int, np.ndarray] = {}
    available = np.zeros(frame_count, dtype=np.int64)
    for word in words:
        first = max(0, math.floor(word.start_s * 1000 / FRAME_MS))
        last = min(frame_count, math.ceil(word.end_s * 1000 / FRAME_MS))
        active.setdefault(word.speaker, np.zeros(frame_count, dtype=bool))[first:last] = True
        available[first:last] = np.maximum(available[first:last], word.available_ms)
    if not active:
        return np.full(frame_count, NO_SPEAKER, dtype=np.int16), available
    speakers = sorted(active)
    stacked = np.stack([active[speaker] for speaker in speakers])
    owner = np.asarray(speakers)[stacked.argmax(axis=0)]
    clean = np.where(stacked.sum(axis=0) == 1, owner, NO_SPEAKER).astype(np.int16)
    return clean, available


async def stream_pcm(api_key: str, pcm: bytes, pacing: float, chunk_ms: int, max_audio_s: float) -> DeepgramResult:
    import websockets

    limit = min(len(pcm), int(max_audio_s * SAMPLE_RATE) * BYTES_PER_SAMPLE)
    chunk_bytes = chunk_ms * BYTES_PER_MS
    cursor = Cursor()
    headers = {"Authorization": f"Token {api_key}"}
    async with websockets.connect(
        listen_url(), additional_headers=headers, max_size=None, ping_interval=None
    ) as socket:

        async def send() -> None:
            loop = asyncio.get_running_loop()
            started = loop.time()
            for offset in range(0, limit, chunk_bytes):
                end = min(offset + chunk_bytes, limit)
                await socket.send(pcm[offset:end])
                cursor.sent_ms = end // BYTES_PER_MS
                await asyncio.sleep(max(0.0, started + cursor.sent_ms / 1000 / pacing - loop.time()))
            await socket.send(json.dumps({"type": "CloseStream"}))

        sender = asyncio.create_task(send())
        async for raw in socket:
            message = json.loads(raw)
            cursor.words.extend(parse_results(message, cursor.sent_ms, pacing))
            if message.get("type") == "Metadata" and sender.done():
                break
        await sender
    return DeepgramResult(cursor.words, limit / BYTES_PER_SAMPLE / SAMPLE_RATE, truncated=limit < len(pcm))
