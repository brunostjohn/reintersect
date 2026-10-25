import numpy as np

from voice_id.audio import float_to_pcm16
from voice_id.chunking import ChunkGeometry
from voice_id.constants import EMBED_DIMS, SAMPLES_PER_FRAME
from voice_id.diarize import diarization_result, embed_clip
from voice_id.models import Models
from voice_id.streaming import StreamSession

GEOMETRY = ChunkGeometry(16_680, 17_040, 72, 160, 512, 1040)


class FakeDiarizer:
    geometry = GEOMETRY

    def __init__(self) -> None:
        self.calls: list[tuple[int, bool, bool]] = []

    def stream_chunk(
        self, audio: np.ndarray, *, first: bool, last: bool, cache: object | None
    ) -> tuple[np.ndarray, object]:
        self.calls.append((len(audio), first, last))
        frames = 72 if not last else (len(audio) - (0 if first else 256)) // 160
        probs = np.zeros((max(frames, 0), 8), dtype=np.float32)
        probs[:, 0] = 0.9
        return probs, "speaker-cache"


class FakeEmbedder:
    def embed_windows(self, windows: np.ndarray) -> np.ndarray:
        vectors = np.zeros((len(windows), EMBED_DIMS), dtype=np.float32)
        vectors[:, 0] = 1.0
        return vectors


def fake_models() -> tuple[Models, FakeDiarizer]:
    diarizer = FakeDiarizer()
    return Models(diarizer=diarizer, embedder=FakeEmbedder()), diarizer


def test_stream_session_emits_contiguous_activity_and_embeddings() -> None:
    models, diarizer = fake_models()
    session = StreamSession(models)
    assert session.ready_message()["latencyMs"] == 1040
    pcm = float_to_pcm16(np.full(16_000 * 5, 0.1, dtype=np.float32))
    results = []
    for offset in range(0, len(pcm), 3_333):
        session.append(pcm[offset : offset + 3_333])
        while session.has_chunk:
            results.append(session.process_chunk())
    results += session.finish()
    messages = [message for result in results for message in result.to_wire()]
    activity = [message for message in messages if message["type"] == "activity"]
    starts = [message["startMs"] for message in activity]
    assert starts == [index * 720 for index in range(len(activity))]
    assert all(len(message["masks"]) == 9 for message in activity[:-1])
    assert sum(len(message["masks"]) for message in activity) * 80 >= 4_920
    embeddings = [message for message in messages if message["type"] == "embedding"]
    assert embeddings and embeddings[0]["speaker"] == 0
    assert embeddings[0]["cleanSpeechMs"] >= 3_000
    assert diarizer.calls[0] == (16_680, True, False)
    assert diarizer.calls[1] == (17_040, False, False)
    assert diarizer.calls[-1][2] is True


def test_short_session_runs_a_single_last_chunk() -> None:
    models, diarizer = fake_models()
    session = StreamSession(models)
    session.append(float_to_pcm16(np.zeros(8_000, dtype=np.float32)))
    assert not session.has_chunk
    results = session.finish()
    assert diarizer.calls == [(8_000, True, True)]
    assert results[0].activity is not None


def test_diarization_result_summarises_clean_speech() -> None:
    masks = np.zeros(100, dtype=np.uint8)
    masks[:50] = 0b1
    masks[50:60] = 0b11
    masks[60:70] = 0b10
    audio = np.full(100 * SAMPLES_PER_FRAME, 0.1, dtype=np.float32)
    wire = diarization_result(masks, audio, FakeEmbedder().embed_windows).to_wire()
    assert wire["frameMs"] == 80 and wire["durationMs"] == 8_000
    speakers = {speaker["index"]: speaker for speaker in wire["speakers"]}
    assert speakers[0]["speechMs"] == 4_800 and speakers[0]["cleanSpeechMs"] == 4_000
    assert speakers[0]["embedding"] is not None and len(speakers[0]["clips"]) == 1
    assert speakers[1]["cleanSpeechMs"] == 800 and speakers[1]["embedding"] is None
    assert speakers[1]["clips"] == []


def test_embed_clip_reports_voiced_ms() -> None:
    audio = np.concatenate([np.zeros(8_000, dtype=np.float32), np.full(16_000, 0.2, dtype=np.float32)])
    result = embed_clip(audio, FakeEmbedder().embed_windows).to_wire()
    assert result["dims"] == EMBED_DIMS and len(result["embedding"]) == EMBED_DIMS
    assert 900 <= result["speechMs"] <= 1_020
