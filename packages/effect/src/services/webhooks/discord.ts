import type { HttpServerRequest } from "@effect/platform";
import { Clock, Config, Effect, Either, Encoding, Schema } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import { DiscordInteractionSchema } from "#schema/discordInteractions";

const SIGNATURE_HEADER = "x-signature-ed25519";
const TIMESTAMP_HEADER = "x-signature-timestamp";
const TOLERANCE_MS = 5 * 60 * 1000;
const ED25519 = { name: "Ed25519" } as const;

const signatureError = (reason: string) =>
  new WebhookSignatureError({ provider: "discord", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "discord", reason });

const hexBytes = (hex: string, reason: string) =>
  Encoding.decodeHex(hex).pipe(
    Either.mapBoth({
      onLeft: () => signatureError(reason),
      onRight: (bytes) => Uint8Array.from(bytes),
    }),
  );

interface VerifyDiscordSignatureOptions {
  readonly publicKey: string;
  readonly timestamp: string;
  readonly signature: string;
  readonly body: string;
  readonly nowMs: number;
}

const verifyDiscordSignature = Effect.fn("webhooks.discord.verifySignature")(function* ({
  publicKey,
  timestamp,
  signature,
  body,
  nowMs,
}: VerifyDiscordSignatureOptions) {
  const sentAtSeconds = Number(timestamp);

  if (timestamp.trim().length === 0 || !Number.isInteger(sentAtSeconds))
    return yield* signatureError("TimestampNotAnInteger");
  if (Math.abs(nowMs - sentAtSeconds * 1000) > TOLERANCE_MS) return yield* signatureError("stale");

  const keyBytes = yield* hexBytes(publicKey, "InvalidPublicKey");
  const signatureBytes = yield* hexBytes(signature, "SignatureMismatch");

  const key = yield* Effect.tryPromise({
    try: () => crypto.subtle.importKey("raw", keyBytes, ED25519, false, ["verify"]),
    catch: () => signatureError("InvalidPublicKey"),
  });

  yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.verify(
        ED25519,
        key,
        signatureBytes,
        new TextEncoder().encode(`${timestamp}${body}`),
      ),
    catch: () => signatureError("SignatureMismatch"),
  }).pipe(
    Effect.filterOrFail(
      (valid) => valid,
      () => signatureError("SignatureMismatch"),
    ),
  );
});

export class DiscordInteractionVerifier extends Effect.Service<DiscordInteractionVerifier>()(
  "@reintersect/effect/webhooks/DiscordInteractionVerifier",
  {
    effect: Effect.gen(function* () {
      const publicKey = yield* Config.string("DISCORD_CONNECT_PUBLIC_KEY");

      const verify = Effect.fn("webhooks.discord.verify")(function* (
        request: HttpServerRequest.HttpServerRequest,
      ) {
        const timestamp = request.headers[TIMESTAMP_HEADER];
        const signature = request.headers[SIGNATURE_HEADER];

        if (timestamp === undefined || signature === undefined)
          return yield* signatureError("MissingSignatureHeaders");

        const body = yield* request.text.pipe(
          Effect.mapError(() => payloadError("UnreadableBody")),
        );
        const nowMs = yield* Clock.currentTimeMillis;

        yield* verifyDiscordSignature({ publicKey, timestamp, signature, body, nowMs });

        const payload = yield* Effect.try({
          try: () => JSON.parse(body) as unknown,
          catch: () => payloadError("InvalidJson"),
        });

        const interaction = yield* Schema.decodeUnknown(DiscordInteractionSchema)(payload).pipe(
          Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
        );

        yield* Effect.annotateCurrentSpan("discord.interaction.type", interaction.type);

        return interaction;
      });

      return { verify };
    }),
    accessors: true,
  },
) {}
