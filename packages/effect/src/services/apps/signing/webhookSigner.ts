import type { AppSignatureFailure } from "./errors";
import type {
  AppWebhookHeadersOptions,
  AppWebhookSecrets,
  SignAppWebhookOptions,
  VerifyAppWebhookOptions,
} from "./types";
import { Headers } from "@effect/platform";
import { Array, Clock, Effect, Either, Option, pipe, Redacted } from "effect";
import {
  APP_DELIVERY_CLASS_HEADER,
  APP_INSTALL_HEADER,
  APP_WEBHOOK_ID_HEADER,
  APP_WEBHOOK_SECRET_PREFIX,
  APP_WEBHOOK_SIGNATURE_HEADER,
  APP_WEBHOOK_SIGNATURE_VERSION,
  APP_WEBHOOK_TIMESTAMP_HEADER,
} from "./constants";
import { AppWebhookSignatureError } from "./errors";
import { generateWebhookSecret, webhookSecretKey } from "./keys";
import { checkTimestamp, hmacSha256, matchesAnyDigest, requiredHeader } from "./signatures";

const SIGNATURE_PREFIX = `${APP_WEBHOOK_SIGNATURE_VERSION},`;

const PREVIEW_SECRET_CONTEXT = "reintersect-preview-signing-v1";

const secretKeys = (secrets: AppWebhookSecrets) => Either.all(Array.map(secrets, webhookSecretKey));

export const previewWebhookSecrets = (secrets: AppWebhookSecrets) =>
  Either.map(secretKeys(secrets), (keys) =>
    Array.map(keys, (key) =>
      Redacted.make(
        `${APP_WEBHOOK_SECRET_PREFIX}${hmacSha256(key, PREVIEW_SECRET_CONTEXT).toString("base64")}`,
      ),
    ),
  );

const signedContent = ({ webhookId, timestamp, body }: Omit<SignAppWebhookOptions, "secrets">) =>
  `${webhookId}.${timestamp}.${body}`;

const offeredDigests = (signatures: string) =>
  pipe(
    signatures.split(" "),
    Array.filterMap((offered) =>
      offered.startsWith(SIGNATURE_PREFIX)
        ? Option.some(Buffer.from(offered.slice(SIGNATURE_PREFIX.length), "base64"))
        : Option.none(),
    ),
  );

const sign = (options: SignAppWebhookOptions) =>
  secretKeys(options.secrets).pipe(
    Either.map((keys) =>
      pipe(
        keys,
        Array.map(
          (key) =>
            `${SIGNATURE_PREFIX}${hmacSha256(key, signedContent(options)).toString("base64")}`,
        ),
        Array.join(" "),
      ),
    ),
  );

export class AppWebhookSigner extends Effect.Service<AppWebhookSigner>()(
  "@reintersect/effect/AppWebhookSigner",
  {
    succeed: {
      generateSecret: generateWebhookSecret,
      sign,
      headers: Effect.fn("appWebhookSigner.headers")(function* (options: AppWebhookHeadersOptions) {
        const nowMs = yield* Clock.currentTimeMillis;

        const timestamp = Math.floor(nowMs / 1000);
        const signature = yield* sign({ ...options, timestamp });

        return {
          [APP_WEBHOOK_ID_HEADER]: options.webhookId,
          [APP_WEBHOOK_TIMESTAMP_HEADER]: String(timestamp),
          [APP_WEBHOOK_SIGNATURE_HEADER]: signature,
          [APP_DELIVERY_CLASS_HEADER]: options.deliveryClass,
          [APP_INSTALL_HEADER]: options.installId,
        };
      }),
      verify: Effect.fn("appWebhookSigner.verify")(function* (options: VerifyAppWebhookOptions) {
        const headers = Headers.fromInput(options.headers);
        const failure = (reason: AppSignatureFailure) => new AppWebhookSignatureError({ reason });

        const keys = yield* secretKeys(options.secrets);
        const fields = yield* Option.all({
          webhookId: requiredHeader(headers, APP_WEBHOOK_ID_HEADER),
          timestamp: requiredHeader(headers, APP_WEBHOOK_TIMESTAMP_HEADER),
          signatures: requiredHeader(headers, APP_WEBHOOK_SIGNATURE_HEADER),
        }).pipe(Either.fromOption(() => failure("MissingHeaders")));
        const nowMs = yield* Clock.currentTimeMillis;
        const timestamp = yield* checkTimestamp({ timestamp: fields.timestamp, nowMs }).pipe(
          Either.mapLeft(failure),
        );

        const content = signedContent({
          webhookId: fields.webhookId,
          timestamp,
          body: options.body,
        });
        const expected = Array.map(keys, (key) => hmacSha256(key, content));

        if (!matchesAnyDigest(expected, offeredDigests(fields.signatures)))
          return yield* failure("SignatureMismatch");

        return { webhookId: fields.webhookId, timestamp };
      }),
    },
  },
) {}
