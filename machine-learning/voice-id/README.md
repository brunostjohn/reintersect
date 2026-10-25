# voice-id

Speaker diarization and identification for Reintersect calls. Deepgram keeps producing the words; this Modal
service says who is speaking:

- **Diarizer**: NVIDIA Nemotron 3 Diarization (`nvidia/Nemotron-3-Diarization`, OpenMDW-1.1, 99M parameters,
  8 speaker channels, 10 ms frames) through Transformers `AutoModelForAudioFrameClassification`. Streaming uses
  `low_latency` (1.04 s input buffer) with one `speaker_cache` per socket; `/diarize` uses the offline-style
  configuration (30.4 s buffer).
- **Embedder**: WeSpeaker ResNet34-LM (`Wespeaker/wespeaker-voxceleb-resnet34-LM`, ONNX, 256-d), CC-BY-4.0.
  Attribution: WeSpeaker project (wenet-e2e/wespeaker), trained on VoxCeleb2.

The wire contract lives in [PROTOCOL.md](PROTOCOL.md).

## Layout

```
src/voice_id/
  service.py           Modal app reintersect-voice (L4, at most 3 containers, scaledown 600 s, 8 concurrent
                       inputs, proxy auth required)
  api.py, ws.py        FastAPI routes: /warm, /embed, /diarize, /stream (X-Voice-Token checked on each)
  models.py            Diarizer and Embedder, loaded once per container
  streaming.py         per-socket streaming session (chunking, masks, rolling embeddings)
  diarize.py           offline diarization and /embed pipelines
  masks.py, embedding_policy.py, matcher.py, audio.py, chunking.py   pure helpers (tested)
  images.py            Modal images; every heavy dependency is pinned here only
  eval/                AMI eval harness (Modal functions plus the python -m voice_id.eval CLI)
tests/                 numpy tests for the pure helpers; test_api.py also needs fastapi and httpx
```

## Pins

| Package | Version | Why |
| --- | --- | --- |
| transformers | 5.18.0 | first PyPI release with `nemotron3_diarization` (5.17.0 lacks it); includes the streaming last-frame fix |
| torch | 2.14.1 | CUDA 13.0 wheels, matching Modal's 580.95.05 driver (CUDA 13.0) |
| onnxruntime-gpu[cuda,cudnn] | 1.30.0 | CUDA 13 build, same major as torch |
| kaldi-native-fbank | 1.22.3 | Kaldi fbank for WeSpeaker; torchaudio stopped at 2.11 and cannot pair with torch 2.14 |
| librosa | 1.0.0 | required by the Nemotron feature extractor |
| numpy | 2.5.3 | numba (via librosa) supports numpy below 2.6 |
| huggingface-hub | 2.1.1 | within transformers' `>=1.31,<3` range |
| fastapi / httpx | 0.142.4 / 0.28.1 | service HTTP and `audioUrl` download |
| pyannote.metrics / pyannote.core | 4.1 / 6.0.1 | eval DER and JER |
| websockets | 17.2 | eval Deepgram client |

Model revisions are pinned in `src/voice_id/constants.py` (Nemotron `f667ed7`, WeSpeaker `f0c48c2`).

## Environments

The service is deployed once per Modal environment, and each one has its own URL, secret, volume and tokens:

| Modal environment | Used by | URL | Deployed by |
| --- | --- | --- | --- |
| `main` | local development (the `dev` Infisical environment) | the printed `*.modal.run` host | hand |
| `staging` | staging | `https://voice.ml-staging.corp.reintersect.com` | push to `dev` |
| `prod` | production | `https://voice.ml.reintersect.com` | push to `main` |

The custom domains come from `DOMAINS_BY_ENVIRONMENT` in `service.py`, which reads `MODAL_ENVIRONMENT` (set by
`modal deploy -e`). The workspace owns the wildcards `*.ml.reintersect.com` and `*.ml-staging.corp.reintersect.com`
(Cloudflare CNAMEs to `cname.modal.domains`, DNS only), so another ML service takes a sibling name under them.
The `*.modal.run` host keeps working beside a custom domain.

Each environment needs, before its first deploy:

- the secret `reintersect-voice` with `VOICE_SERVICE_TOKEN` (required; a container cannot serve a request without
  it), optionally `VOICE_SERVICE_TOKEN_PREVIOUS` during a rotation, and optionally `HF_TOKEN` (both models are public
  and ungated, so the token only lifts anonymous Hugging Face rate limits);
- a workspace proxy token allowed for that environment (see below).

The `reintersect-voice-models` volume is created on the first deploy, and the first container downloads both models
into it (`/models/hf`); later cold starts read them from there. The eval needs the `reintersect-voice-eval` secret
(`DEEPGRAM_API_KEY`) and creates the `reintersect-voice-eval` volume, only in the environment it runs in.

```sh
modal secret create -e staging reintersect-voice VOICE_SERVICE_TOKEN=<random 32+ byte token>
modal workspace proxy-tokens create --name reintersect-voice-staging
modal workspace proxy-tokens allow <wk- token id> staging    # required: this workspace scopes proxy tokens
modal secret create -e staging reintersect-voice-eval DEEPGRAM_API_KEY=<key>   # eval only
```

Give every environment its own app token and proxy token. The `bruno-89274` workspace scopes proxy tokens to
environments: a new token opens nothing until `allow` names its environment, and the edge answers
`invalid credentials for proxy authorization` until then. Allow each token for its own environment only.

## Deploy

`Deploy voice service 🎙️` in `push.yml` deploys `staging` on a push to `dev` and `prod` on a push to `main`
whenever `machine-learning/voice-id/` changed, before the backend and worker deploy. Deploy `main` by hand, and
any environment by hand after a push whose run was superseded before it compared the change. Run from
`machine-learning/voice-id/` (the local environment only holds numpy, modal and the dev tools):

```sh
uv run modal deploy -e staging -m voice_id.service
curl -H "Modal-Key: $VOICE_SERVICE_PROXY_KEY" -H "Modal-Secret: $VOICE_SERVICE_PROXY_SECRET" \
  -H "X-Voice-Token: $VOICE_SERVICE_TOKEN" https://<printed host>/warm
```

Set the URL as `VOICE_SERVICE_URL`, and the token, proxy key and proxy secret as `VOICE_SERVICE_TOKEN`,
`VOICE_SERVICE_PROXY_KEY` and `VOICE_SERVICE_PROXY_SECRET`, in the matching Infisical environment and, for staging and
production, as Railway shared variables bound on Backend and Worker (see `docs/operations/deployment.mdx`).

## Auth

Two checks guard every route, including the `/stream` upgrade:

1. `requires_proxy_auth=True`: Modal's edge rejects a request without a valid `Modal-Key` and `Modal-Secret` before a
   container starts, so an anonymous caller cannot wake an L4.
2. `X-Voice-Token`: the app compares the header with `VOICE_SERVICE_TOKEN` (or `VOICE_SERVICE_TOKEN_PREVIOUS`) in
   constant time. HTTP routes answer `401`; `/stream` refuses the upgrade before accepting it. The `Authorization`
   header is never read, because Modal's proxy also accepts `Authorization: Bearer <wk- id>.<ws- secret>` and the two
   must not be confused.

`max_containers=3` caps what a leaked pair of credentials can cost, and `/embed`, `/diarize` and `/stream` bound what
one request can make the container do (see [PROTOCOL.md](PROTOCOL.md)).

### Rotating the app token

1. Write the new value as `VOICE_SERVICE_TOKEN` and the current one as `VOICE_SERVICE_TOKEN_PREVIOUS`
   (`modal secret create -e <env> reintersect-voice ... --force` replaces the whole secret, so repeat `HF_TOKEN` if
   it is set), then redeploy. New containers accept both values.
2. Set the new `VOICE_SERVICE_TOKEN` in Infisical for the backend and the worker and roll them out.
3. Recreate the secret without `VOICE_SERVICE_TOKEN_PREVIOUS` and redeploy.

### Rotating the proxy token

1. `modal workspace proxy-tokens create --name <name>` and `allow` it for the environment.
2. Set the new `VOICE_SERVICE_PROXY_KEY` and `VOICE_SERVICE_PROXY_SECRET` in Infisical and roll out the backend and the
   worker. Both tokens work in the meantime.
3. `modal workspace proxy-tokens delete <old wk- token id>`.

## Eval

Compares (A) Nemotron streaming + WeSpeaker, (B) Nemotron offline + WeSpeaker and (C) Deepgram nova-3
`diarize=true` + WeSpeaker on AMI (CC-BY-4.0). Speakers are enrolled from their own headsets in meetings a and b
(up to 60 s of solo speech, 3 to 10 s clips) and tested on the single distant mic of meetings c and d. One enrolled
speaker per test meeting is held out as unknown.

```sh
uv run python -m voice_id.eval run --smoke              # ES2004c and ES2004d, budget $3 by default
uv run python -m voice_id.eval fetch --run <run id>     # into artifacts/<run id>/
uv run python -m voice_id.eval rescore --run <run id>   # metrics and sweeps again, CPU only, no model runs
uv run python -m voice_id.eval run --full --budget-usd 10   # all six series; do not run without approval
```

`run` options:

- `--enroll-channel headset|room` (default `headset`): `room` cuts enrollment clips from the `Array1-01` audio of
  meetings a and b instead of each speaker's headset (same solo-speech regions, 3 to 10 s clips, 60 s per speaker).
  Enrollment embeddings are cached per series and channel under `cache/enroll/` in the eval volume and reused by
  later runs without a GPU call.
- `--emission default|fast` (default `default`): the system A emission schedule. `fast` emits at 2 s of clean
  speech, then every 2 s until 12 s, then +5 s until 30 s and +15 s after (2, 4, ..., 12, 17, 22, 27, 32, 47 s).
  The deployed service always uses `default`.
- `--systems A,B,C` (default all): run only some systems. Without C there is no Deepgram call.

`run` starts a detached ephemeral Modal app, so closing the laptop does not stop it. Outputs land in the
`reintersect-voice-eval` volume under `runs/<run id>/` (`report.json`, `report.md`, cached embeddings as `.npz`).
The report defines every metric at the top. Thresholds are swept offline on cached embeddings: ACCEPT 0.45 to 0.80
step 0.025, SUGGEST = ACCEPT - 0.1, MARGIN in {0.03, 0.05, 0.08, 0.12}; the best point maximises identification
accuracy with unknown false accepts at or below 2%. The enrollment cap sweep reruns that point with K in
{4, 8, 16, 24} samples per person.

Deepgram audio streams at real time, like production calls (38-minute streams faster than real time were dropped by Deepgram; client pings are off); arrival times are mapped back to real-time
audio ms for latency metrics.

## Cost notes

- L4 is ~$0.80/h. The service keeps a container 10 minutes after the last request (`scaledown_window=600`), so a
  single `/warm` costs about $0.13 of idle time. At most 3 containers run at once (about $2.40/h at the cap), and a
  `/stream` socket that receives no audio for 15 minutes is closed so it cannot hold a container for the 6 hour
  session timeout.
- Smoke eval estimate: ~76 minutes of test audio, ~$0.52 of Deepgram streaming ($0.41/audio hour) plus ~$0.20 of
  L4 time, plus small CPU charges for data prep, Deepgram streaming and scoring. The watchdog aborts once the
  estimate passes `--budget-usd`; it checks between remote calls, so a running call finishes first.
- `--full` covers 12 test meetings (about 6 hours of audio, roughly $3 to $4).

## Local checks

```sh
uv run --no-project --with numpy --with pytest --with fastapi==0.142.4 --with httpx==0.28.1 \
  pytest machine-learning/voice-id/tests -q   # from the repo root
uvx ruff check machine-learning/voice-id
```
