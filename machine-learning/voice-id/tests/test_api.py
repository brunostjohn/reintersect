import httpx
import pytest
from fastapi import WebSocketDisconnect
from fastapi.testclient import TestClient

from test_streaming_and_diarize import fake_models
from voice_id import api
from voice_id.api import EMBED_MAX_BYTES, PREVIOUS_TOKEN_ENV, TOKEN_ENV, TOKEN_HEADER, create_app
from voice_id.constants import EMBED_DIMS
from voice_id.ws import CLOSE_NORMAL, CLOSE_POLICY

TOKEN = "voice-token"
AUTHORIZED = {TOKEN_HEADER: TOKEN}
AUDIO_HOST = "aphrodite.account.r2.cloudflarestorage.com"
AUDIO_URL = f"https://{AUDIO_HOST}/memo.webm?X-Amz-Signature=abc"
ONE_SECOND_PCM = bytes(32_000)


@pytest.fixture(autouse=True)
def service_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(TOKEN_ENV, TOKEN)
    monkeypatch.delenv(PREVIOUS_TOKEN_ENV, raising=False)


def service(transport: httpx.AsyncBaseTransport | None = None, idle_timeout_s: float = 60.0) -> TestClient:
    models, _ = fake_models()
    return TestClient(create_app(models, stream_idle_timeout_s=idle_timeout_s, audio_transport=transport))


def recording(response: httpx.Response) -> tuple[httpx.MockTransport, list[httpx.URL]]:
    requested: list[httpx.URL] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requested.append(request.url)
        return response

    return httpx.MockTransport(handle), requested


@pytest.mark.parametrize(
    "headers",
    [{}, {TOKEN_HEADER: "wrong-token"}, {"Authorization": f"Bearer {TOKEN}"}],
)
def test_http_routes_need_the_voice_token_header(headers: dict[str, str]) -> None:
    client = service()
    for response in (
        client.get("/warm", headers=headers),
        client.post("/embed", headers=headers, content=ONE_SECOND_PCM),
        client.post("/diarize", headers=headers, json={"audioUrl": AUDIO_URL}),
    ):
        assert response.status_code == 401
        assert response.json()["reason"] == "Unauthorized"


def test_the_previous_token_still_works_during_a_rotation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(PREVIOUS_TOKEN_ENV, "old-token")
    client = service()
    assert client.get("/warm", headers=AUTHORIZED).status_code == 200
    assert client.get("/warm", headers={TOKEN_HEADER: "old-token"}).status_code == 200
    assert client.get("/warm", headers={TOKEN_HEADER: "other-token"}).status_code == 401


@pytest.mark.parametrize(
    ("path", "headers"),
    [
        ("/stream", {}),
        ("/stream", {TOKEN_HEADER: "wrong-token"}),
        ("/stream", {"Authorization": f"Bearer {TOKEN}"}),
        (f"/stream?token={TOKEN}", {}),
    ],
)
def test_stream_refuses_the_upgrade_before_accepting(
    monkeypatch: pytest.MonkeyPatch, path: str, headers: dict[str, str]
) -> None:
    sessions: list[object] = []
    monkeypatch.setattr(api, "StreamSession", sessions.append)
    with pytest.raises(WebSocketDisconnect) as closed, service().websocket_connect(path, headers=headers):
        pass
    assert closed.value.code == CLOSE_POLICY
    assert sessions == []


def test_stream_sends_ready_with_the_voice_token_header() -> None:
    with service().websocket_connect("/stream", headers=AUTHORIZED) as socket:
        assert socket.receive_json()["type"] == "ready"


def test_stream_closes_a_socket_that_stops_sending_audio() -> None:
    with service(idle_timeout_s=0.05).websocket_connect("/stream", headers=AUTHORIZED) as socket:
        assert socket.receive_json()["type"] == "ready"
        error = socket.receive_json()
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert (error["type"], error["reason"]) == ("error", "Idle")
    assert (closed.value.code, closed.value.reason) == (CLOSE_NORMAL, "Idle")


@pytest.mark.parametrize(
    "audio_url",
    [
        "https://evil.example/memo.webm",
        f"http://{AUDIO_HOST}/memo.webm",
        f"https://{AUDIO_HOST}.evil.example/memo.webm",
        "https://r2.cloudflarestorage.com/memo.webm",
        "https://169.254.169.254/latest/meta-data",
        "not a url",
    ],
)
def test_diarize_rejects_an_audio_url_outside_object_storage(audio_url: str) -> None:
    transport, requested = recording(httpx.Response(200, content=b"audio"))
    response = service(transport).post("/diarize", headers=AUTHORIZED, json={"audioUrl": audio_url})
    assert response.status_code == 400
    assert response.json()["reason"] == "BadAudio"
    assert requested == []


def test_diarize_does_not_follow_a_redirect() -> None:
    transport, requested = recording(httpx.Response(302, headers={"location": "http://169.254.169.254/latest"}))
    response = service(transport).post("/diarize", headers=AUTHORIZED, json={"audioUrl": AUDIO_URL})
    assert response.status_code == 400
    assert response.json() == {"reason": "BadAudio", "message": "audioUrl returned HTTP 302"}
    assert [url.host for url in requested] == [AUDIO_HOST]


def test_diarize_accepts_only_a_json_audio_url() -> None:
    transport, requested = recording(httpx.Response(200, content=b"audio"))
    response = service(transport).post(
        "/diarize", headers={**AUTHORIZED, "content-type": "audio/wav"}, content=b"RIFF....WAVE"
    )
    assert response.status_code == 400
    assert response.json()["reason"] == "BadAudio"
    assert requested == []


def test_embed_reads_a_clip_within_the_limit() -> None:
    response = service().post("/embed", headers=AUTHORIZED, content=ONE_SECOND_PCM)
    assert response.status_code == 200
    assert response.json()["dims"] == EMBED_DIMS


def test_embed_rejects_a_declared_body_over_the_limit() -> None:
    response = service().post("/embed", headers=AUTHORIZED, content=bytes(EMBED_MAX_BYTES + 2))
    assert response.status_code == 413
    assert response.json()["reason"] == "BadAudio"


def test_embed_caps_a_chunked_body_while_reading_it() -> None:
    chunks = iter([bytes(EMBED_MAX_BYTES), bytes(2)])
    response = service().post("/embed", headers=AUTHORIZED, content=chunks)
    assert response.status_code == 413
    assert response.json()["reason"] == "BadAudio"
