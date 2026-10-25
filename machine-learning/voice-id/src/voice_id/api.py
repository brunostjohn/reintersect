import asyncio
import hmac
import json
import logging
import os
import tempfile
from collections.abc import Callable
from concurrent.futures import Executor, ThreadPoolExecutor
from pathlib import Path
from typing import Final, TypeVar

import httpx
import numpy as np
from fastapi import Depends, FastAPI, Request, WebSocket
from fastapi.responses import JSONResponse

from voice_id.audio import BadAudioError, decode_file, pcm16_to_float
from voice_id.constants import (
    BYTES_PER_SAMPLE,
    DIARIZER_MODEL_ID,
    EMBED_MAX_MS,
    EMBED_MIN_MS,
    EMBEDDER_MODEL_ID,
    SAMPLES_PER_MS,
)
from voice_id.diarize import diarize_offline, embed_clip
from voice_id.models import Models
from voice_id.streaming import StreamSession
from voice_id.ws import CLOSE_POLICY, STREAM_IDLE_TIMEOUT_S, StreamConnection

logger = logging.getLogger(__name__)

TOKEN_ENV: Final = "VOICE_SERVICE_TOKEN"
PREVIOUS_TOKEN_ENV: Final = "VOICE_SERVICE_TOKEN_PREVIOUS"
TOKEN_HEADER: Final = "x-voice-token"
AUDIO_HOST_SUFFIX: Final = ".r2.cloudflarestorage.com"
MAX_DOWNLOAD_BYTES: Final = 1 << 30
MAX_DIARIZE_BODY_BYTES: Final = 16 << 10
MAX_DIARIZE_AUDIO_MS: Final = 6 * 60 * 60 * 1000
EMBED_MAX_BYTES: Final = EMBED_MAX_MS * SAMPLES_PER_MS * BYTES_PER_SAMPLE
DOWNLOAD_TIMEOUT_S: Final = 60.0

T = TypeVar("T")


class ServiceError(Exception):
    def __init__(self, status: int, reason: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.reason = reason
        self.message = message


def accepted_tokens() -> tuple[str, ...]:
    return tuple(token for token in (os.environ[TOKEN_ENV], os.environ.get(PREVIOUS_TOKEN_ENV)) if token)


def token_matches(presented: str | None, accepted: tuple[str, ...]) -> bool:
    return presented is not None and any(hmac.compare_digest(presented.encode(), token.encode()) for token in accepted)


async def run_in(executor: Executor, function: Callable[..., T], *args: object) -> T:
    try:
        return await asyncio.get_running_loop().run_in_executor(executor, function, *args)
    except BadAudioError as error:
        raise ServiceError(400, "BadAudio", str(error)) from error


async def read_body(request: Request, limit: int, message: str) -> bytes:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        raise ServiceError(413, "BadAudio", message)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            raise ServiceError(413, "BadAudio", message)
    return bytes(body)


def parse_audio_url(body: bytes) -> httpx.URL:
    try:
        payload = json.loads(body)
    except ValueError as error:
        raise ServiceError(400, "BadAudio", "Body must be JSON with an audioUrl") from error
    raw = payload.get("audioUrl") if isinstance(payload, dict) else None
    if not isinstance(raw, str):
        raise ServiceError(400, "BadAudio", "Body must be JSON with an audioUrl")
    try:
        url = httpx.URL(raw)
    except httpx.InvalidURL as error:
        raise ServiceError(400, "BadAudio", "audioUrl is not a valid URL") from error
    if url.scheme != "https" or not url.host.endswith(AUDIO_HOST_SUFFIX):
        raise ServiceError(400, "BadAudio", "audioUrl must be an https object storage URL")
    return url


async def download(url: httpx.URL, destination: Path, transport: httpx.AsyncBaseTransport | None) -> None:
    received = 0
    try:
        async with (
            httpx.AsyncClient(follow_redirects=False, timeout=DOWNLOAD_TIMEOUT_S, transport=transport) as client,
            client.stream("GET", url) as response,
        ):
            if response.status_code != 200:
                raise ServiceError(400, "BadAudio", f"audioUrl returned HTTP {response.status_code}")
            with destination.open("wb") as file:
                async for chunk in response.aiter_bytes():
                    received += len(chunk)
                    if received > MAX_DOWNLOAD_BYTES:
                        raise ServiceError(400, "BadAudio", "audioUrl is larger than 1 GiB")
                    file.write(chunk)
    except httpx.HTTPError as error:
        raise ServiceError(400, "BadAudio", "audioUrl could not be fetched") from error


def parse_embed_body(body: bytes) -> np.ndarray:
    if len(body) % BYTES_PER_SAMPLE:
        raise ServiceError(400, "BadAudio", "PCM16 body must have an even number of bytes")
    length_ms = len(body) // BYTES_PER_SAMPLE // SAMPLES_PER_MS
    if not EMBED_MIN_MS <= length_ms <= EMBED_MAX_MS:
        raise ServiceError(400, "BadAudio", "Audio must be between 0.5 s and 30 s")
    return pcm16_to_float(body)


def create_app(
    models: Models,
    *,
    stream_idle_timeout_s: float = STREAM_IDLE_TIMEOUT_S,
    audio_transport: httpx.AsyncBaseTransport | None = None,
) -> FastAPI:
    tokens = accepted_tokens()
    stream_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stream")
    batch_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="batch")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    def require_token(request: Request) -> None:
        if not token_matches(request.headers.get(TOKEN_HEADER), tokens):
            raise ServiceError(401, "Unauthorized", "Missing or invalid X-Voice-Token header")

    @app.exception_handler(ServiceError)
    async def service_error(_: Request, error: ServiceError) -> JSONResponse:
        return JSONResponse({"reason": error.reason, "message": error.message}, status_code=error.status)

    @app.exception_handler(Exception)
    async def internal_error(_: Request, error: Exception) -> JSONResponse:
        logger.error("request failed", exc_info=error)
        return JSONResponse({"reason": "Internal", "message": "The request failed"}, status_code=500)

    @app.get("/warm", dependencies=[Depends(require_token)])
    async def warm() -> dict[str, object]:
        return {"ok": True, "diarizer": DIARIZER_MODEL_ID, "embedder": EMBEDDER_MODEL_ID}

    @app.post("/embed", dependencies=[Depends(require_token)])
    async def embed(request: Request) -> dict[str, object]:
        samples = parse_embed_body(await read_body(request, EMBED_MAX_BYTES, "Audio must be between 0.5 s and 30 s"))
        result = await run_in(batch_executor, embed_clip, samples, models.embedder.embed_windows)
        return result.to_wire()

    @app.post("/diarize", dependencies=[Depends(require_token)])
    async def diarize(request: Request) -> dict[str, object]:
        url = parse_audio_url(await read_body(request, MAX_DIARIZE_BODY_BYTES, "Body must be JSON with an audioUrl"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "input"
            await download(url, path, audio_transport)
            audio = await run_in(batch_executor, decode_file, path, MAX_DIARIZE_AUDIO_MS)
        result = await run_in(batch_executor, diarize_offline, models, audio)
        return result.to_wire()

    @app.websocket("/stream")
    async def stream(websocket: WebSocket) -> None:
        if not token_matches(websocket.headers.get(TOKEN_HEADER), tokens):
            await websocket.close(code=CLOSE_POLICY)
            return
        await websocket.accept()
        session = StreamSession(models)
        connection = StreamConnection(websocket, session, stream_executor, stream_idle_timeout_s)
        await websocket.send_json(session.ready_message())
        await connection.run()

    return app
