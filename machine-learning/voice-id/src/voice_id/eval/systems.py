from dataclasses import dataclass

import numpy as np

from voice_id.audio import duration_ms, float_to_pcm16
from voice_id.constants import EMBED_DIMS, FRAME_MS, SAMPLE_RATE, SAMPLES_PER_FRAME, SAMPLES_PER_MS
from voice_id.diarize import diarize_offline, embed_clip
from voice_id.embedding_policy import Emission, EmissionSchedule, RollingEmbeddings
from voice_id.eval.ami import Clip
from voice_id.eval.config import DEEPGRAM_MERGE_GAP_S
from voice_id.eval.deepgram import Word, word_frames, word_segments
from voice_id.masks import Segment, masks_to_segments
from voice_id.models import Models
from voice_id.streaming import StreamSession

REPLAY_BLOCK_FRAMES = 9


@dataclass(frozen=True)
class SystemOutput:
    duration_ms: int
    segments: np.ndarray
    emission_cluster: np.ndarray
    emission_at_ms: np.ndarray
    emission_clean_ms: np.ndarray
    emission_embedding: np.ndarray

    def to_arrays(self) -> dict[str, np.ndarray]:
        return {
            "duration_ms": np.asarray(self.duration_ms),
            "segments": self.segments,
            "emission_cluster": self.emission_cluster,
            "emission_at_ms": self.emission_at_ms,
            "emission_clean_ms": self.emission_clean_ms,
            "emission_embedding": self.emission_embedding,
        }

    @classmethod
    def from_arrays(cls, arrays: dict[str, np.ndarray]) -> "SystemOutput":
        return cls(
            duration_ms=int(arrays["duration_ms"]),
            segments=arrays["segments"].reshape(-1, 3),
            emission_cluster=arrays["emission_cluster"],
            emission_at_ms=arrays["emission_at_ms"],
            emission_clean_ms=arrays["emission_clean_ms"],
            emission_embedding=arrays["emission_embedding"].reshape(-1, EMBED_DIMS),
        )


def segment_array(segments: list[Segment]) -> np.ndarray:
    rows = [(segment.start_ms / 1000, segment.end_ms / 1000, segment.speaker) for segment in segments]
    return np.asarray(rows, dtype=np.float64).reshape(-1, 3)


def system_output(audio: np.ndarray, segments: np.ndarray, emissions: list[Emission]) -> SystemOutput:
    return SystemOutput(
        duration_ms=duration_ms(audio),
        segments=segments,
        emission_cluster=np.asarray([emission.speaker for emission in emissions], dtype=np.int64),
        emission_at_ms=np.asarray([emission.at_ms for emission in emissions], dtype=np.int64),
        emission_clean_ms=np.asarray([emission.clean_speech_ms for emission in emissions], dtype=np.int64),
        emission_embedding=np.asarray([emission.embedding for emission in emissions], dtype=np.float32).reshape(
            -1, EMBED_DIMS
        ),
    )


def run_streaming(models: Models, audio: np.ndarray, schedule: EmissionSchedule) -> SystemOutput:
    session = StreamSession(models, schedule)
    results = []
    for start in range(0, len(audio), SAMPLE_RATE):
        session.append(float_to_pcm16(audio[start : start + SAMPLE_RATE]))
        while session.has_chunk:
            results.append(session.process_chunk())
    results.extend(session.finish())
    activities = [result.activity for result in results if result.activity is not None]
    masks = np.concatenate([activity.masks for activity in activities]) if activities else np.zeros(0, np.uint8)
    emissions = [emission for result in results for emission in result.emissions]
    return system_output(audio, segment_array(masks_to_segments(masks)), emissions)


def run_offline(models: Models, audio: np.ndarray) -> SystemOutput:
    result = diarize_offline(models, audio)
    emissions = [
        Emission(speaker.index, speaker.embedding, speaker.clean_speech_ms, result.duration_ms)
        for speaker in result.speakers
        if speaker.embedding is not None
    ]
    return system_output(audio, segment_array(result.segments), emissions)


def run_replay(models: Models, audio: np.ndarray, words: list[Word]) -> SystemOutput:
    frame_count = -(-len(audio) // SAMPLES_PER_FRAME)
    clean, available = word_frames(words, frame_count)
    padded = np.pad(audio, (0, frame_count * SAMPLES_PER_FRAME - len(audio)))
    rolling = RollingEmbeddings(models.embedder.embed_windows)
    emissions: list[Emission] = []
    known_ms = 0
    for start in range(0, frame_count, REPLAY_BLOCK_FRAMES):
        end = min(start + REPLAY_BLOCK_FRAMES, frame_count)
        known_ms = max(known_ms, int(available[start:end].max(initial=0)), end * FRAME_MS)
        block_audio = padded[start * SAMPLES_PER_FRAME : end * SAMPLES_PER_FRAME]
        emissions.extend(rolling.add_frames(clean[start:end], block_audio, known_ms))
    segments = np.asarray(word_segments(words, DEEPGRAM_MERGE_GAP_S), dtype=np.float64).reshape(-1, 3)
    return system_output(audio, segments, emissions)


def embed_clips(models: Models, clips: list[Clip], audio: np.ndarray) -> np.ndarray:
    embeddings = [
        embed_clip(
            audio[clip.start_ms * SAMPLES_PER_MS : clip.end_ms * SAMPLES_PER_MS], models.embedder.embed_windows
        ).embedding
        for clip in clips
    ]
    return np.asarray(embeddings, dtype=np.float32).reshape(-1, EMBED_DIMS)
