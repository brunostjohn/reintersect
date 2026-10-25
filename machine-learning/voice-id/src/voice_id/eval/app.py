import asyncio
import logging
import os
from typing import Final

import modal

from voice_id.constants import (
    EVAL_APP_NAME,
    EVAL_MOUNT,
    EVAL_SECRET_NAME,
    EVAL_VOLUME_NAME,
    MODELS_MOUNT,
    MODELS_VOLUME_NAME,
)
from voice_id.embedding_policy import ScheduleName
from voice_id.eval.config import GPU_IDLE_TAIL_S, EnrollChannel, Mode, RunOptions, SystemName
from voice_id.images import eval_image

HOUR_S: Final = 3_600

app = modal.App(EVAL_APP_NAME)
eval_volume = modal.Volume.from_name(EVAL_VOLUME_NAME, create_if_missing=True)
models_volume = modal.Volume.from_name(MODELS_VOLUME_NAME, create_if_missing=True)


@app.function(image=eval_image, volumes={EVAL_MOUNT: eval_volume}, timeout=2 * HOUR_S)
def prepare(
    meetings: list[str], array_meetings: list[str], headset_meetings: list[str]
) -> dict[str, dict[str, object]]:
    from voice_id.eval.data import prepare_meetings

    logging.basicConfig(level=logging.INFO)
    eval_volume.reload()
    manifest = prepare_meetings(meetings, array_meetings, headset_meetings)
    eval_volume.commit()
    return manifest


@app.function(
    image=eval_image,
    volumes={EVAL_MOUNT: eval_volume},
    secrets=[modal.Secret.from_name(EVAL_SECRET_NAME)],
    timeout=3 * HOUR_S,
)
def deepgram(run_id: str, meeting: str, max_audio_s: float) -> dict[str, object]:
    from voice_id.eval.jobs import deepgram_meeting

    eval_volume.reload()
    result = asyncio.run(deepgram_meeting(os.environ["DEEPGRAM_API_KEY"], run_id, meeting, max_audio_s))
    eval_volume.commit()
    return result


@app.cls(
    image=eval_image,
    gpu="L4",
    scaledown_window=GPU_IDLE_TAIL_S,
    timeout=2 * HOUR_S,
    volumes={MODELS_MOUNT: models_volume, EVAL_MOUNT: eval_volume},
)
class EvalWorker:
    @modal.enter()
    def load(self) -> None:
        from voice_id.models import load_models

        logging.basicConfig(level=logging.INFO)
        self.models = load_models()
        models_volume.commit()

    @modal.method()
    def enroll(self, run_id: str, series: str, meetings: list[str], source: EnrollChannel) -> dict[str, object]:
        from voice_id.eval.jobs import enroll_series

        eval_volume.reload()
        result = enroll_series(self.models, run_id, series, meetings, source)
        eval_volume.commit()
        return result

    @modal.method()
    def run_system(self, run_id: str, system: SystemName, meeting: str, emission: ScheduleName) -> dict[str, object]:
        from voice_id.eval.jobs import run_system

        eval_volume.reload()
        result = run_system(self.models, run_id, system, meeting, emission)
        eval_volume.commit()
        return result


class ModalRemote:
    def __init__(self) -> None:
        self._worker = EvalWorker()

    def prepare(
        self, meetings: list[str], array_meetings: list[str], headset_meetings: list[str]
    ) -> dict[str, dict[str, object]]:
        return prepare.remote(meetings, array_meetings, headset_meetings)

    def enroll(self, run_id: str, series: str, meetings: list[str], source: EnrollChannel) -> dict[str, object]:
        return self._worker.enroll.remote(run_id, series, meetings, source)

    def run_system(self, run_id: str, system: SystemName, meeting: str, emission: ScheduleName) -> dict[str, object]:
        return self._worker.run_system.remote(run_id, system, meeting, emission)

    def start_deepgram(self, run_id: str, meeting: str, max_audio_s: float) -> modal.FunctionCall:
        return deepgram.spawn(run_id, meeting, max_audio_s)

    def commit(self) -> None:
        eval_volume.commit()

    def reload(self) -> None:
        eval_volume.reload()


@app.function(image=eval_image, volumes={EVAL_MOUNT: eval_volume}, timeout=6 * HOUR_S)
def orchestrate(run_id: str, mode: Mode, budget_usd: float, options: dict[str, object]) -> dict[str, object]:
    from voice_id.eval.pipeline import orchestrate as run

    logging.basicConfig(level=logging.INFO)
    return run(run_id, mode, budget_usd, RunOptions.from_json(options), ModalRemote())


@app.function(image=eval_image, volumes={EVAL_MOUNT: eval_volume}, timeout=HOUR_S)
def rescore(run_id: str) -> dict[str, object]:
    from voice_id.eval.results import rescore_run

    eval_volume.reload()
    summary = rescore_run(run_id)
    eval_volume.commit()
    return summary
