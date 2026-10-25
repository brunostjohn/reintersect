# Reintersect voice service protocol

This is the wire contract between Reintersect's backend and the Modal app `reintersect-voice`. Field names are
camelCase. Names and shapes below are fixed; additions are listed under "Additions beyond the brief".

## Base URL and auth

- The base URL is printed by `modal deploy` (an `https://...modal.run` host for `VoiceService.web`), one per Modal
  environment.
- Every request, including the `WS /stream` upgrade, carries three headers:
  - `Modal-Key: <proxy token id>` and `Modal-Secret: <proxy token secret>`. Modal's edge rejects a request without a
    valid pair before any container starts.
  - `X-Voice-Token: <VOICE_SERVICE_TOKEN>`. HTTP requests without it, or with another value, get `401`
    `Unauthorized`; a `/stream` upgrade without it is refused before the socket is accepted (an HTTP `403` on the
    upgrade). During a rotation `VOICE_SERVICE_TOKEN_PREVIOUS` is accepted too.
- `Authorization` is not read, and tokens are never accepted in the URL.

## Model ids

- `MODEL_ID` strings are `<name>@<first 7 chars of the pinned Hugging Face revision>`:
  - diarizer: `nemotron-3-diarization@f667ed7`
  - embedder: `wespeaker-resnet34-lm@f0c48c2`
- `model` is the name part and `modelVersion` the 7-char revision part, so `${model}@${modelVersion}` is the
  `MODEL_ID`. Store `MODEL_ID` with every embedding; embeddings from different embedder ids are not comparable.

## Audio and embeddings

- PCM bodies and frames are PCM16 little-endian, 16 kHz, mono.
- Every embedding is 256 float numbers, L2-normalised. It is the L2-normalised mean of per-window WeSpeaker
  embeddings over 2 s windows with a 1 s hop. Audio shorter than 2 s is repeated to fill one window.
- Compare embeddings with cosine similarity (a dot product, since they are unit length).

## `GET /warm`

Forces the container (and both models) to load.

```json
{ "ok": true, "diarizer": "nemotron-3-diarization@f667ed7", "embedder": "wespeaker-resnet34-lm@f0c48c2" }
```

## `POST /embed`

Body: `application/octet-stream`, PCM16LE 16 kHz mono, 0.5 s to 30 s (16,000 to 960,000 bytes, even length). A body
over 960,000 bytes, by `Content-Length` or while it is read, gets `413` `BadAudio` without being read further.

```json
{ "model": "wespeaker-resnet34-lm", "modelVersion": "f0c48c2", "dims": 256, "embedding": [0.01, "...256 numbers"], "speechMs": 4230 }
```

`speechMs` is the voiced duration from an energy VAD (30 ms frames). When at least 500 ms is voiced, the embedding
uses only the voiced frames; otherwise it uses the whole clip.

## `POST /diarize`

Body: JSON `{ "audioUrl": "https://..." }`, at most 16 KiB. `audioUrl` is a presigned GET of any ffmpeg-decodable
file (webm/opus, mp4/aac, ogg, wav):

- it must be `https` on a host ending in `.r2.cloudflarestorage.com` (the presigned R2 URLs `S3Service.getFile` signs
  for the `aphrodite` bucket); any other URL is `400` `BadAudio` and is never fetched;
- redirects are not followed, and any status other than `200` is `400` `BadAudio`;
- the download is capped at 1 GiB, and audio that decodes to more than 6 hours is `400` `BadAudio`.

Any other body is `400` `BadAudio`. Runs the offline-style configuration (30.4 s input buffer).

```json
{
  "model": "nemotron-3-diarization",
  "modelVersion": "f667ed7",
  "durationMs": 2334368,
  "frameMs": 80,
  "segments": [{ "startMs": 0, "endMs": 2080, "speaker": 0 }],
  "speakers": [
    {
      "index": 0,
      "speechMs": 612480,
      "cleanSpeechMs": 540160,
      "embedding": [0.02, "...256 numbers"],
      "embedder": "wespeaker-resnet34-lm@f0c48c2",
      "clips": [{ "startMs": 120400, "endMs": 130400 }]
    }
  ]
}
```

- `segments` are merged runs per speaker channel on the 80 ms grid, sorted by `startMs` then `speaker`. Segments of
  different speakers can overlap.
- `speaker` / `index` is a speaker channel 0 to 7, numbered by order of first arrival in this recording.
- `speechMs` counts 80 ms frames where the channel is active; `cleanSpeechMs` counts frames where it is the only
  active channel.
- `embedding` uses clean frames only and is `null` when `cleanSpeechMs < 3000`.
- `clips` holds up to 5 clean spans of 3 s to 10 s, best (longest) first. Spans longer than 10 s are trimmed to
  their middle 10 s.

## `WS /stream`

One socket is one diarization session with its own speaker cache. Speaker channel numbers are stable for the life
of the socket only.

Client to server:

- binary frames: PCM16LE 16 kHz mono, any size (a trailing odd byte is kept for the next frame), at most 2 MiB each
  (Modal's WebSocket message limit);
- text `{ "type": "finish" }` to flush. Audio sent after `finish` is ignored.

Server to client (JSON text):

- `{ "type": "ready", "diarizer": MODEL_ID, "embedder": MODEL_ID, "latencyMs": 1040 }` once, after auth.
- `{ "type": "activity", "startMs": number, "frameMs": 80, "masks": number[] }`
  - one 8-bit mask per 80 ms frame; bit `i` set means speaker channel `i` is active (10 ms probability above 0.5
    anywhere in the 80 ms frame);
  - `startMs` is relative to the first audio byte of the session; messages are contiguous (each `startMs` equals
    the previous `startMs + masks.length * 80`);
  - in `low_latency` mode a message covers 720 ms (9 masks) and arrives once 1.04 s of audio past its start has
    been received; the final message after `finish` can be shorter.
- `{ "type": "embedding", "speaker": number, "embedding": number[256], "cleanSpeechMs": number, "atMs": number }`
  - rolling embedding of one speaker channel, from frames where exactly that channel is active;
  - emitted when clean speech first reaches 3000 ms, then each time it passes the next threshold: +5000 ms while
    the previous threshold is below 30000 ms, +15000 ms after that (3000, 8000, ..., 28000, 33000, 48000, 63000,
    ...). If one step crosses several thresholds, one message is sent;
  - `atMs` is the session audio position (ms since the first byte) that the triggering chunk needed, including
    its look-ahead; the embedding improves as more speech is averaged in.
- `{ "type": "done" }` after `finish` has been processed (the last chunk runs with `is_last_audio_chunk=True`).
- `{ "type": "error", "reason": "BadAudio" | "Overloaded" | "Internal" | "Idle", "message": string }`

A missing or wrong `X-Voice-Token` never reaches the socket: the server closes before accepting (code 1008, an HTTP
`403` on the upgrade), sends no message and starts no session. Every `error` is followed by the server closing the
socket with the reason as the close reason:

| reason | when | close code |
| --- | --- | --- |
| `BadAudio` | a text frame that is not `{ "type": "finish" }` | 1003 |
| `Overloaded` | more than 10 s of received audio is waiting to be processed | 1013 |
| `Internal` | model or processing failure | 1011 |
| `Idle` | no binary frame for 15 minutes (900 s) since the session started or the last frame | 1000 |

After `done` the server closes with 1000. A session can last up to 6 hours (Modal function timeout). A client that
gets `Idle` opens a new socket when it has audio again; that socket is a new session with new speaker channels.

## Additions beyond the brief

- HTTP errors return JSON `{ "reason": "Unauthorized" | "BadAudio" | "Internal", "message": string }` with status
  401, 400, 413 or 500. A request Modal's edge rejects for missing proxy credentials gets Modal's own response, not
  this body.
- Modal caps a single HTTP request at 150 s. A `/diarize` call that runs longer answers `303` with a result URL to
  follow (the same path plus a call id query parameter, about 20 hops or 50 minutes at most). Standard fetch clients
  follow it as a `GET` and keep the `Modal-Key`, `Modal-Secret` and `X-Voice-Token` headers, since it is the same
  origin. The worker waits up to 45 minutes (`DIARIZE_TIMEOUT`) because a client timeout counts as `Unavailable`
  and is retried, and every retry starts another full pass on the GPU.

## Matcher reference (port this exactly)

Source of truth: `src/voice_id/matcher.py`. Inputs are unit-length embeddings.

- Per enrolled person with samples `S`: `score = max(mean(top 3 of cosine(q, s) for s in S), cosine(q, centroid))`,
  where `centroid` is the L2-normalised mean of the samples (top 3 means fewer when the person has fewer samples).
- Rank persons by score descending, ties by person id ascending. `best`, `second` (`-1` when only one person).
- Decision: `accept` if `best >= ACCEPT` and `best - second >= MARGIN`; else `suggest` if `best >= ACCEPT - 0.1`;
  else `unknown`. `suggest` names the best person but is not shown as a name.
- Live session (per call, per cluster):
  - a locked cluster never changes;
  - if the decision is not `accept`, or the accepted person is locked to another cluster, the streak resets and the
    cluster shows no name;
  - an `accept` extends the streak when it names the same person as the previous accept, otherwise starts a
    streak of 1; the cluster shows that person;
  - a streak of 2 locks the cluster to the person for the session, and any other unlocked cluster showing that
    person drops back to no name;
  - optional suggestion: a cluster may hint the person from its latest `suggest` or `accept` decision unless that
    person is locked to another cluster (locked clusters hint their locked person); locking a person clears that
    hint on other unlocked clusters.
- Offline (post-meeting) pass: decide every cluster once, then hand accepted persons to clusters by score descending
  (ties by cluster index); a person already handed out leaves the later cluster without a name.
- Sample cap: append the new sample; while over the cap `K`, drop the sample whose highest cosine to another sample
  of the same person is largest; ties drop the oldest.
- ACCEPT and MARGIN come from the eval report (best operating point with unknown false accepts at or below 2%).
