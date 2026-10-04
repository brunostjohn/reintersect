import type { HttpServerRequest } from "@effect/platform";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Clock, Config, Effect, Either, Option, pipe, Redacted } from "effect";
import { WebhookPayloadError, WebhookSignatureError } from "#errors/index";
import { decodeSlackEnvelope } from "#schema/slackEvents";

const TIMESTAMP_HEADER = "x-slack-request-timestamp";
const SIGNATURE_HEADER = "x-slack-signature";
const RETRY_NUM_HEADER = "x-slack-retry-num";
const RETRY_REASON_HEADER = "x-slack-retry-reason";
const SIGNATURE_VERSION = "v0";
const TOLERANCE_MS = 5 * 60 * 1000;

const signatureError = (reason: string) => new WebhookSignatureError({ provider: "slack", reason });

const payloadError = (reason: string) => new WebhookPayloadError({ provider: "slack", reason });

interface VerifySlackSignatureOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly timestamp: string;
  readonly signature: string;
  readonly body: string;
  readonly nowMs: number;
}

export const verifySlackSignature = ({
  secret,
  timestamp,
  signature,
  body,
  nowMs,
}: VerifySlackSignatureOptions) => {
  const sentAtSeconds = Number(timestamp);

  if (timestamp.trim().length === 0 || !Number.isInteger(sentAtSeconds))
    return Either.left(signatureError("TimestampNotAnInteger"));
  if (Math.abs(nowMs - sentAtSeconds * 1000) > TOLERANCE_MS)
    return Either.left(signatureError("stale"));

  const expected = Buffer.from(
    `${SIGNATURE_VERSION}=${createHmac("sha256", Redacted.value(secret))
      .update(`${SIGNATURE_VERSION}:${timestamp}:${body}`)
      .digest("hex")}`,
  );
  const offered = Buffer.from(signature);

  return offered.length === expected.length && timingSafeEqual(offered, expected)
    ? Either.void
    : Either.left(signatureError("SignatureMismatch"));
};

const readRetry = (headers: HttpServerRequest.HttpServerRequest["headers"]) =>
  pipe(
    Option.fromNullable(headers[RETRY_NUM_HEADER]),
    Option.map(Number),
    Option.filter(Number.isInteger),
    Option.map((number) => ({ number, reason: headers[RETRY_REASON_HEADER] ?? "" })),
  );

export class SlackEventVerifier extends Effect.Service<SlackEventVerifier>()(
  "@reintersect/effect/webhooks/SlackEventVerifier",
  {
    effect: Effect.gen(function* () {
      const secret = yield* Config.redacted("SLACK_CONNECT_SIGNING_SECRET");

      const verifiedBody = Effect.fn("webhooks.slack.verify")(function* (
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

        yield* verifySlackSignature({ secret, timestamp, signature, body, nowMs });

        return body;
      });

      const parse = Effect.fn("webhooks.slack.parse")(function* (
        request: HttpServerRequest.HttpServerRequest,
      ) {
        const body = yield* verifiedBody(request);

        const payload = yield* Effect.try({
          try: () => JSON.parse(body) as unknown,
          catch: () => payloadError("InvalidJson"),
        });

        const envelope = yield* decodeSlackEnvelope(payload).pipe(
          Effect.mapError(() => payloadError("PayloadDidNotMatchSchema")),
        );
        const retry = readRetry(request.headers);

        yield* Effect.annotateCurrentSpan({
          "slack.envelope.type": envelope.type,
          "slack.retry.number": Option.match(retry, {
            onNone: () => 0,
            onSome: ({ number }) => number,
          }),
        });

        return { envelope, retry };
      });

      const parseForm = (request: HttpServerRequest.HttpServerRequest) =>
        verifiedBody(request).pipe(
          Effect.map((body) => Object.fromEntries(new URLSearchParams(body))),
        );

      return { parse, parseForm };
    }),
    accessors: true,
  },
) {}
