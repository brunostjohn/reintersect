import type { VoiceServiceCredentials } from "./types";
import { Config, Effect, Option, Redacted } from "effect";

const STREAM_PATH = "/stream";
const PROXY_KEY_HEADER = "modal-key";
const PROXY_SECRET_HEADER = "modal-secret";
const TOKEN_HEADER = "x-voice-token";

export const VOICE_SERVICE_HEADER_NAMES = [PROXY_KEY_HEADER, PROXY_SECRET_HEADER, TOKEN_HEADER];

const trimTrailingSlashes = (url: string) => url.replace(/\/+$/u, "");

export const VoiceServiceEndpointConfig = Config.all({
  url: Config.string("VOICE_SERVICE_URL").pipe(Config.map(trimTrailingSlashes)),
  credentials: Config.all({
    token: Config.redacted("VOICE_SERVICE_TOKEN"),
    proxyKey: Config.redacted("VOICE_SERVICE_PROXY_KEY"),
    proxySecret: Config.redacted("VOICE_SERVICE_PROXY_SECRET"),
  }),
}).pipe(
  Config.map(({ url, credentials }) => ({
    httpUrl: url,
    streamUrl: `${url.replace(/^http/u, "ws")}${STREAM_PATH}`,
    credentials,
  })),
);

export const voiceServiceHeaders = ({ token, proxyKey, proxySecret }: VoiceServiceCredentials) => ({
  [PROXY_KEY_HEADER]: Redacted.value(proxyKey),
  [PROXY_SECRET_HEADER]: Redacted.value(proxySecret),
  [TOKEN_HEADER]: Redacted.value(token),
});

export const VoiceIdentityEnabledConfig = Config.boolean("VOICE_IDENTITY_ENABLED").pipe(
  Config.withDefault(true),
);

const warnWhenUnconfigured = Option.match({
  onNone: () =>
    Effect.logWarning(
      "Voice identity is enabled but VOICE_SERVICE_URL, VOICE_SERVICE_TOKEN, VOICE_SERVICE_PROXY_KEY or VOICE_SERVICE_PROXY_SECRET is missing, so it runs disabled",
    ),
  onSome: () => Effect.void,
});

export const voiceServiceEndpoint = VoiceIdentityEnabledConfig.pipe(
  Effect.flatMap((enabled) =>
    Effect.if(enabled, {
      onTrue: () =>
        Config.option(VoiceServiceEndpointConfig).pipe(Effect.tap(warnWhenUnconfigured)),
      onFalse: () => Effect.succeedNone,
    }),
  ),
);
