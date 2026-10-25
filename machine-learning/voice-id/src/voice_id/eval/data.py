import logging
import tempfile
import wave
import zipfile
from pathlib import Path
from typing import Final

from voice_id.eval.ami import (
    ANNOTATIONS_ZIP,
    MEETINGS_XML_MEMBER,
    SPLITS,
    Interval,
    RefSegment,
    array_url,
    headset_url,
    parse_meetings_xml,
    parse_rttm,
    parse_uem,
    rttm_url,
    split_list_url,
    uem_url,
)
from voice_id.eval.config import DATA_DIR

logger = logging.getLogger(__name__)

DOWNLOAD_TIMEOUT_S: Final = 120.0
MEETINGS_XML: Final = DATA_DIR / "meetings.xml"


def meeting_dir(meeting: str) -> Path:
    return DATA_DIR / meeting


def array_path(meeting: str) -> Path:
    return meeting_dir(meeting) / f"{meeting}.Array1-01.wav"


def headset_path(meeting: str, channel: int) -> Path:
    return meeting_dir(meeting) / f"{meeting}.Headset-{channel}.wav"


def rttm_path(meeting: str) -> Path:
    return meeting_dir(meeting) / f"{meeting}.rttm"


def uem_path(meeting: str) -> Path:
    return meeting_dir(meeting) / f"{meeting}.uem"


def download(url: str, destination: Path) -> None:
    import httpx

    if destination.exists():
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    partial = destination.with_suffix(destination.suffix + ".part")
    logger.info("downloading %s", url)
    with httpx.stream("GET", url, follow_redirects=True, timeout=DOWNLOAD_TIMEOUT_S) as response:
        response.raise_for_status()
        with partial.open("wb") as file:
            for chunk in response.iter_bytes():
                file.write(chunk)
    partial.rename(destination)


def ensure_meetings_xml() -> None:
    if MEETINGS_XML.exists():
        return
    with tempfile.TemporaryDirectory() as directory:
        archive = Path(directory) / "annotations.zip"
        download(ANNOTATIONS_ZIP, archive)
        with zipfile.ZipFile(archive) as bundle:
            MEETINGS_XML.parent.mkdir(parents=True, exist_ok=True)
            MEETINGS_XML.write_bytes(bundle.read(MEETINGS_XML_MEMBER))


def meeting_channels() -> dict[str, dict[str, int]]:
    return parse_meetings_xml(MEETINGS_XML.read_bytes())


def split_lists() -> dict[str, set[str]]:
    for split in SPLITS:
        download(split_list_url(split), DATA_DIR / "lists" / f"{split}.meetings.txt")
    return {split: set((DATA_DIR / "lists" / f"{split}.meetings.txt").read_text().split()) for split in SPLITS}


def resolve_split(meeting: str, lists: dict[str, set[str]]) -> str:
    return next(split for split in SPLITS if meeting in lists[split])


def wav_duration_ms(path: Path) -> int:
    with wave.open(str(path), "rb") as reader:
        return round(reader.getnframes() * 1000 / reader.getframerate())


def prepare_meetings(
    meetings: list[str], array_meetings: list[str], headset_meetings: list[str]
) -> dict[str, dict[str, object]]:
    ensure_meetings_xml()
    channels = meeting_channels()
    lists = split_lists()
    manifest: dict[str, dict[str, object]] = {}
    for meeting in meetings:
        split = resolve_split(meeting, lists)
        download(rttm_url(split, meeting), rttm_path(meeting))
        download(uem_url(split, meeting), uem_path(meeting))
        if meeting in array_meetings:
            download(array_url(meeting), array_path(meeting))
        if meeting in headset_meetings:
            for channel in sorted(set(channels[meeting].values())):
                download(headset_url(meeting, channel), headset_path(meeting, channel))
        audio = (
            array_path(meeting) if meeting in array_meetings else headset_path(meeting, min(channels[meeting].values()))
        )
        manifest[meeting] = {
            "split": split,
            "durationMs": wav_duration_ms(audio),
            "channels": channels[meeting],
            "sources": [
                source
                for source, wanted in (("array", array_meetings), ("headset", headset_meetings))
                if meeting in wanted
            ],
        }
    return manifest


def load_reference(meeting: str) -> tuple[list[RefSegment], list[Interval]]:
    return parse_rttm(rttm_path(meeting).read_text()), parse_uem(uem_path(meeting).read_text())
