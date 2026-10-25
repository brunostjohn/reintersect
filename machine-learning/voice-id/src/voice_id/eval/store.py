import json
from pathlib import Path

import numpy as np

from voice_id.constants import EMBEDDER_VERSION
from voice_id.eval.config import ENROLL_CACHE_DIR, ENROLL_MAX_MS, EnrollChannel, SystemName, run_dir
from voice_id.eval.deepgram import Word


def output_path(run_id: str, system: SystemName, meeting: str) -> Path:
    return run_dir(run_id) / "systems" / system / f"{meeting}.npz"


def enrollment_path(run_id: str, series: str) -> Path:
    return run_dir(run_id) / "enroll" / f"{series}.npz"


def enrollment_cache_path(series: str, channel: EnrollChannel) -> Path:
    return ENROLL_CACHE_DIR / f"{series}-{channel}-{EMBEDDER_VERSION}-{ENROLL_MAX_MS // 1000}s.npz"


def words_path(run_id: str, meeting: str) -> Path:
    return run_dir(run_id) / "deepgram" / f"{meeting}.json"


def save_arrays(path: Path, arrays: dict[str, np.ndarray]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("wb") as file:
        np.savez_compressed(file, **arrays)


def load_arrays(path: Path) -> dict[str, np.ndarray]:
    with np.load(path, allow_pickle=False) as archive:
        return {name: archive[name] for name in archive.files}


def save_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=False))


def load_json(path: Path) -> object:
    return json.loads(path.read_text())


def save_words(path: Path, words: list[Word]) -> None:
    rows = [[word.start_s, word.end_s, word.speaker, word.available_ms] for word in words]
    save_json(path, rows)


def load_words(path: Path) -> list[Word]:
    rows = load_json(path)
    return [Word(float(start), float(end), int(speaker), int(available)) for start, end, speaker, available in rows]
