import asyncio
import json
import logging
from concurrent.futures import Executor
from typing import Final

from fastapi import WebSocket, WebSocketDisconnect

from voice_id.constants import BYTES_PER_SAMPLE, MAX_STREAM_BACKLOG_MS, SAMPLES_PER_MS
from voice_id.streaming import StepResult, StreamSession

logger = logging.getLogger(__name__)

CLOSE_NORMAL: Final = 1000
CLOSE_UNSUPPORTED: Final = 1003
CLOSE_POLICY: Final = 1008
CLOSE_INTERNAL: Final = 1011
CLOSE_TRY_LATER: Final = 1013
STREAM_IDLE_TIMEOUT_S: Final = 900


def pump(session: StreamSession, data: bytes) -> tuple[list[StepResult], int]:
    session.append(data)
    results: list[StepResult] = []
    while session.has_chunk:
        results.append(session.process_chunk())
    return results, session.backlog_ms


def is_finish(text: str) -> bool:
    try:
        message = json.loads(text)
    except json.JSONDecodeError:
        return False
    return isinstance(message, dict) and message.get("type") == "finish"


class StreamConnection:
    def __init__(
        self,
        websocket: WebSocket,
        session: StreamSession,
        executor: Executor,
        idle_timeout_s: float = STREAM_IDLE_TIMEOUT_S,
    ) -> None:
        self._websocket = websocket
        self._session = session
        self._executor = executor
        self._idle_timeout_s = idle_timeout_s
        self._last_frame_at = 0.0
        self._incoming = bytearray()
        self._wakeup = asyncio.Event()
        self._send_lock = asyncio.Lock()
        self._finish_requested = False
        self._session_backlog_ms = 0
        self._closed = False

    async def run(self) -> None:
        self._last_frame_at = asyncio.get_running_loop().time()
        tasks = {
            asyncio.create_task(self._receive()),
            asyncio.create_task(self._process()),
            asyncio.create_task(self._watch_idle()),
        }
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        for task in done:
            if task.exception() is not None:
                logger.error("stream connection task failed", exc_info=task.exception())

    async def fail(self, reason: str, message: str, code: int) -> None:
        await self._send({"type": "error", "reason": reason, "message": message})
        await self._close(code, reason)

    async def _receive(self) -> None:
        loop = asyncio.get_running_loop()
        while True:
            message = await self._websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
            if self._finish_requested:
                continue
            if message.get("bytes") is not None:
                self._last_frame_at = loop.time()
                self._incoming.extend(message["bytes"])
                if self._backlog_ms() > MAX_STREAM_BACKLOG_MS:
                    await self.fail("Overloaded", "Audio is arriving faster than it can be processed", CLOSE_TRY_LATER)
                    return
            elif is_finish(message.get("text") or ""):
                self._last_frame_at = loop.time()
                self._finish_requested = True
            else:
                await self.fail("BadAudio", "Expected PCM16 binary frames or a finish message", CLOSE_UNSUPPORTED)
                return
            self._wakeup.set()

    async def _process(self) -> None:
        loop = asyncio.get_running_loop()
        try:
            while True:
                await self._wakeup.wait()
                self._wakeup.clear()
                data = bytes(self._incoming)
                self._incoming.clear()
                results, self._session_backlog_ms = await loop.run_in_executor(
                    self._executor, pump, self._session, data
                )
                await self._send_results(results)
                if self._finish_requested and not self._incoming:
                    await self._send_results(await loop.run_in_executor(self._executor, self._session.finish))
                    await self._send({"type": "done"})
                    await self._close(CLOSE_NORMAL)
                    return
        except Exception:
            logger.exception("stream processing failed")
            await self.fail("Internal", "Stream processing failed", CLOSE_INTERNAL)

    async def _watch_idle(self) -> None:
        loop = asyncio.get_running_loop()
        while (remaining_s := self._last_frame_at + self._idle_timeout_s - loop.time()) > 0:
            await asyncio.sleep(remaining_s)
        await self.fail("Idle", f"No audio arrived for {self._idle_timeout_s:g} s", CLOSE_NORMAL)

    def _backlog_ms(self) -> int:
        return len(self._incoming) // BYTES_PER_SAMPLE // SAMPLES_PER_MS + self._session_backlog_ms

    async def _send_results(self, results: list[StepResult]) -> None:
        for result in results:
            for message in result.to_wire():
                await self._send(message)

    async def _send(self, message: dict[str, object]) -> None:
        async with self._send_lock:
            if self._closed:
                return
            try:
                await self._websocket.send_json(message)
            except WebSocketDisconnect:
                self._closed = True

    async def _close(self, code: int, reason: str | None = None) -> None:
        async with self._send_lock:
            if not self._closed:
                self._closed = True
                await self._websocket.close(code, reason)
