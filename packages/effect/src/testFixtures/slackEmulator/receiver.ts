import type {
  EmulatedSlackEvent,
  SlackEventRelay,
  SlackJson,
} from "#testFixtures/slackEmulator/types";
import { createHmac } from "node:crypto";
import { HttpServerRequest } from "@effect/platform";
import {
  Array,
  Clock,
  Effect,
  Either,
  Exit,
  Option,
  Predicate,
  Redacted,
  Ref,
  Runtime,
  Schema,
} from "effect";
import { SlackEventCallbackSchema } from "#schema/slackEvents";
import { verifySlackSignature } from "#services/webhooks/slack";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_SIGNING_SECRET,
} from "#testFixtures/slackEmulator/seed";
import { listen } from "#testFixtures/slackEmulator/server";

const TIMESTAMP_HEADER = "x-slack-request-timestamp";

const SIGNATURE_HEADER = "x-slack-signature";

const EVENTS_PATH = "/connect/slack/events";

const RETRY_HEADERS = { "x-slack-retry-num": "1", "x-slack-retry-reason": "http_timeout" };

const Json: Schema.Schema<SlackJson> = Schema.Union(
  Schema.String,
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
  Schema.Array(Schema.suspend((): Schema.Schema<SlackJson> => Json)),
  Schema.Record({
    key: Schema.String,
    value: Schema.suspend((): Schema.Schema<SlackJson> => Json),
  }),
);

const JsonObject = Schema.parseJson(Schema.Record({ key: Schema.String, value: Json }));

const decodeCallback = Schema.decodeUnknownOption(SlackEventCallbackSchema, {
  onExcessProperty: "ignore",
});

interface SignedRequestOptions {
  readonly url: string;
  readonly body: string;
  readonly nowMs: number;
  readonly retryHeaders?: Readonly<Record<string, string>>;
}

const signedRequest = ({ url, body, nowMs, retryHeaders = {} }: SignedRequestOptions) => {
  const timestamp = String(Math.floor(nowMs / 1000));
  const signature = createHmac("sha256", SLACK_EMULATOR_SIGNING_SECRET)
    .update(`v0:${timestamp}:${body}`)
    .digest("hex");

  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [TIMESTAMP_HEADER]: timestamp,
      [SIGNATURE_HEADER]: `v0=${signature}`,
      ...retryHeaders,
    },
    body,
  });
};

const outcomeResponse = (outcome: Exit.Exit<unknown, unknown>) =>
  Exit.match(outcome, {
    onSuccess: (value) => Response.json(value ?? { ok: true }),
    onFailure: () => new Response(null, { status: 500 }),
  });

export const makeEventReceiver = Effect.gen(function* () {
  const events = yield* Ref.make<ReadonlyArray<EmulatedSlackEvent>>([]);
  const relay = yield* Ref.make(Option.none<SlackEventRelay>());

  const receive = Effect.fn("slackEmulator.receiveEvent")(function* (request: Request) {
    const body = yield* Effect.promise(() => request.text());
    const nowMs = yield* Clock.currentTimeMillis;
    const handler = yield* Ref.get(relay);
    const received = yield* Schema.decodeUnknown(JsonObject)(body).pipe(Effect.orDie);

    const signatureVerified = Either.isRight(
      verifySlackSignature({
        secret: Redacted.make(SLACK_EMULATOR_SIGNING_SECRET),
        timestamp: request.headers.get(TIMESTAMP_HEADER) ?? "",
        signature: request.headers.get(SIGNATURE_HEADER) ?? "",
        body,
        nowMs,
      }),
    );
    const appIdAdded = signatureVerified && !Predicate.hasProperty(received, "api_app_id");
    const payload = appIdAdded
      ? { ...received, api_app_id: SLACK_EMULATOR_CONNECT_APP.appId }
      : received;
    const forwarded = appIdAdded
      ? signedRequest({ url: request.url, body: JSON.stringify(payload), nowMs })
      : new Request(request.url, { method: "POST", headers: request.headers, body });
    const outcome = yield* Effect.transposeMapOption(handler, (handle) =>
      Effect.promise(() => handle(forwarded)),
    );

    yield* Ref.update(
      events,
      Array.append({
        payload,
        callback: decodeCallback(payload),
        signatureVerified,
        appIdAdded,
        outcome,
      }),
    );

    return Option.match(outcome, {
      onNone: () => Response.json({ ok: true }),
      onSome: outcomeResponse,
    });
  });

  const runPromise = Runtime.runPromise(yield* Effect.runtime<never>());
  const origin = yield* listen((request) => runPromise(receive(request)));
  const url = `${origin}${EVENTS_PATH}`;

  const redeliver = ({ payload }: EmulatedSlackEvent) =>
    Effect.map(Clock.currentTimeMillis, (nowMs) =>
      HttpServerRequest.fromWeb(
        signedRequest({ url, body: JSON.stringify(payload), nowMs, retryHeaders: RETRY_HEADERS }),
      ),
    );

  return { url, events, relay, redeliver };
});
