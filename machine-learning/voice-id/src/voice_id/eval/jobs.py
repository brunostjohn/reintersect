import numpy as np

from voice_id.audio import float_to_pcm16, read_wav
from voice_id.constants import EMBED_DIMS
from voice_id.embedding_policy import SCHEDULES, ScheduleName
from voice_id.eval.ami import Clip, enrollment_clips, parse_rttm, sole_speaker_spans
from voice_id.eval.config import DEEPGRAM_CHUNK_MS, DEEPGRAM_PACING, ENROLL_MAX_MS, EnrollChannel, SystemName
from voice_id.eval.data import array_path, headset_path, meeting_channels, rttm_path
from voice_id.eval.deepgram import stream_pcm
from voice_id.eval.store import (
    enrollment_cache_path,
    enrollment_path,
    load_words,
    output_path,
    save_arrays,
    save_words,
    words_path,
)
from voice_id.eval.systems import embed_clips, run_offline, run_replay, run_streaming
from voice_id.models import Models


def enroll_series(
    models: Models, run_id: str, series: str, meetings: list[str], source: EnrollChannel
) -> dict[str, object]:
    channels = meeting_channels()
    persons = sorted({person for meeting in meetings for person in channels[meeting]})
    references = {meeting: parse_rttm(rttm_path(meeting).read_text()) for meeting in meetings}
    clips_by_person = {
        person: enrollment_clips(
            [
                (meeting, sole_speaker_spans(references[meeting], person))
                for meeting in meetings
                if person in channels[meeting]
            ],
            person,
            ENROLL_MAX_MS,
        )
        for person in persons
    }
    embeddings: dict[Clip, np.ndarray] = {}
    for meeting in meetings:
        room = read_wav(array_path(meeting)) if source == "room" else None
        for person, channel in channels[meeting].items():
            clips = [clip for clip in clips_by_person[person] if clip.meeting == meeting]
            if clips:
                audio = room if room is not None else read_wav(headset_path(meeting, channel))
                embeddings.update(zip(clips, embed_clips(models, clips, audio), strict=True))
    ordered = [clip for person in persons for clip in clips_by_person[person]]
    arrays = {
        "person_ids": np.asarray([clip.person for clip in ordered], dtype=str),
        "embeddings": np.asarray([embeddings[clip] for clip in ordered], dtype=np.float32).reshape(-1, EMBED_DIMS),
        "meetings": np.asarray([clip.meeting for clip in ordered], dtype=str),
        "start_ms": np.asarray([clip.start_ms for clip in ordered], dtype=np.int64),
        "end_ms": np.asarray([clip.end_ms for clip in ordered], dtype=np.int64),
    }
    save_arrays(enrollment_path(run_id, series), arrays)
    save_arrays(enrollment_cache_path(series, source), arrays)
    return {
        "series": series,
        "source": source,
        "persons": sorted({clip.person for clip in ordered}),
        "clips": len(ordered),
        "seconds": sum(clip.end_ms - clip.start_ms for clip in ordered) / 1000,
    }


def run_system(
    models: Models, run_id: str, system: SystemName, meeting: str, emission: ScheduleName
) -> dict[str, object]:
    audio = read_wav(array_path(meeting))
    match system:
        case "A":
            output = run_streaming(models, audio, SCHEDULES[emission])
        case "B":
            output = run_offline(models, audio)
        case "C":
            output = run_replay(models, audio, load_words(words_path(run_id, meeting)))
    save_arrays(output_path(run_id, system, meeting), output.to_arrays())
    return {
        "system": system,
        "meeting": meeting,
        "segments": len(output.segments),
        "emissions": len(output.emission_cluster),
        "emission": emission if system == "A" else "default",
    }


async def deepgram_meeting(api_key: str, run_id: str, meeting: str, max_audio_s: float) -> dict[str, object]:
    pcm = float_to_pcm16(read_wav(array_path(meeting)))
    result = await stream_pcm(api_key, pcm, DEEPGRAM_PACING, DEEPGRAM_CHUNK_MS, max_audio_s)
    save_words(words_path(run_id, meeting), result.words)
    return {
        "meeting": meeting,
        "audioSeconds": result.audio_seconds,
        "truncated": result.truncated,
        "words": len(result.words),
    }
