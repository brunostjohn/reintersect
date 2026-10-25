import xml.etree.ElementTree as ElementTree
from dataclasses import dataclass
from typing import Final, TypeAlias

from voice_id.constants import CLIP_MAX_MS, CLIP_MIN_MS

AUDIO_BASE: Final = "https://groups.inf.ed.ac.uk/ami/AMICorpusMirror/amicorpus"
ANNOTATIONS_ZIP: Final = "https://groups.inf.ed.ac.uk/ami/AMICorpusAnnotations/ami_public_manual_1.6.2.zip"
MEETINGS_XML_MEMBER: Final = "corpusResources/meetings.xml"
SETUP_COMMIT: Final = "67c2d539286e89f68952d5dcf83912bd9f01dfae"
SETUP_BASE: Final = f"https://raw.githubusercontent.com/pyannote/AMI-diarization-setup/{SETUP_COMMIT}"
SPLITS: Final = ("test", "dev", "train")

Interval: TypeAlias = tuple[float, float]


@dataclass(frozen=True)
class RefSegment:
    start_s: float
    end_s: float
    speaker: str


@dataclass(frozen=True)
class Clip:
    person: str
    meeting: str
    start_ms: int
    end_ms: int


def array_url(meeting: str) -> str:
    return f"{AUDIO_BASE}/{meeting}/audio/{meeting}.Array1-01.wav"


def headset_url(meeting: str, channel: int) -> str:
    return f"{AUDIO_BASE}/{meeting}/audio/{meeting}.Headset-{channel}.wav"


def split_list_url(split: str) -> str:
    return f"{SETUP_BASE}/lists/{split}.meetings.txt"


def rttm_url(split: str, meeting: str) -> str:
    return f"{SETUP_BASE}/only_words/rttms/{split}/{meeting}.rttm"


def uem_url(split: str, meeting: str) -> str:
    return f"{SETUP_BASE}/uems/{split}/{meeting}.uem"


def parse_rttm(text: str) -> list[RefSegment]:
    rows = [line.split() for line in text.splitlines() if line.startswith("SPEAKER")]
    return [RefSegment(float(row[3]), float(row[3]) + float(row[4]), row[7]) for row in rows]


def parse_uem(text: str) -> list[Interval]:
    rows = [line.split() for line in text.splitlines() if line.strip()]
    return [(float(row[2]), float(row[3])) for row in rows]


def parse_meetings_xml(data: bytes) -> dict[str, dict[str, int]]:
    root = ElementTree.fromstring(data)
    return {
        meeting.attrib["observation"]: {
            speaker.attrib["global_name"]: int(speaker.attrib["channel"])
            for speaker in meeting.iter("speaker")
            if "channel" in speaker.attrib and "global_name" in speaker.attrib
        }
        for meeting in root.iter("meeting")
        if "observation" in meeting.attrib
    }


def merge_intervals(intervals: list[Interval]) -> list[Interval]:
    merged: list[Interval] = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def subtract_intervals(base: list[Interval], removed: list[Interval]) -> list[Interval]:
    result: list[Interval] = []
    for start, end in merge_intervals(base):
        cursor = start
        for cut_start, cut_end in merge_intervals(removed):
            if cut_end <= cursor or cut_start >= end:
                continue
            if cut_start > cursor:
                result.append((cursor, cut_start))
            cursor = max(cursor, cut_end)
        if cursor < end:
            result.append((cursor, end))
    return result


def sole_speaker_spans(segments: list[RefSegment], speaker: str) -> list[Interval]:
    own = [(segment.start_s, segment.end_s) for segment in segments if segment.speaker == speaker]
    others = [(segment.start_s, segment.end_s) for segment in segments if segment.speaker != speaker]
    return subtract_intervals(own, others)


def split_span_ms(start_ms: int, end_ms: int, min_ms: int, max_ms: int) -> list[tuple[int, int]]:
    pieces = [(cursor, min(cursor + max_ms, end_ms)) for cursor in range(start_ms, end_ms, max_ms)]
    return [(piece_start, piece_end) for piece_start, piece_end in pieces if piece_end - piece_start >= min_ms]


def enrollment_clips(
    spans_by_meeting: list[tuple[str, list[Interval]]],
    person: str,
    budget_ms: int,
    min_ms: int = CLIP_MIN_MS,
    max_ms: int = CLIP_MAX_MS,
) -> list[Clip]:
    clips: list[Clip] = []
    remaining = budget_ms
    for meeting, spans in spans_by_meeting:
        for start_s, end_s in spans:
            for start_ms, end_ms in split_span_ms(round(start_s * 1000), round(end_s * 1000), min_ms, max_ms):
                length = min(end_ms - start_ms, remaining)
                if length < min_ms:
                    return clips
                clips.append(Clip(person, meeting, start_ms, start_ms + length))
                remaining -= length
    return clips


def holdout_speaker(candidates: list[str], test_index: int) -> str | None:
    ordered = sorted(candidates)
    return ordered[test_index % len(ordered)] if ordered else None
