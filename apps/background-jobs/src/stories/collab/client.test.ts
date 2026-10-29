import type { StoryReadResult, StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import {
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  Array,
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Equal,
  Exit,
  Layer,
  MutableRef,
  Ref,
  Tracer,
} from "effect";
import { vi } from "vitest";
import { StoryCollabClient } from "#stories/collab/client";
import {
  StoryCollabDecodeError,
  StoryCollabNotConfiguredError,
  StoryCollabNotFoundError,
  StoryCollabRejectedError,
  StoryCollabUnavailableError,
} from "#stories/collab/errors";

const SECRET = "collab-service-secret-7f3a91";

const BASE_URL = "http://collab.internal:4100";

const STORY_ID = "story1";

const WRITE: StoryWriteRequest = {
  origin: {
    kind: "agent",
    writeId: "write1",
    passGate: null,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops: [{ _tag: "setTitle", emoji: null, title: "Launch" }],
  durability: "applied",
};

const WRITE_RESULT: StoryWriteResult = {
  coreSeq: 4,
  results: [
    {
      _tag: "applied",
      opIndex: 0,
      blockIds: [],
      before: [
        { type: "storyTitle", attrs: { emoji: null }, content: [{ type: "text", text: "Draft" }] },
      ],
      after: [
        { type: "storyTitle", attrs: { emoji: null }, content: [{ type: "text", text: "Launch" }] },
      ],
      inverse: [],
    },
  ],
};

const READ_RESULT: StoryReadResult = {
  doc: { type: "doc", content: [{ type: "paragraph", attrs: { blockId: "p1" } }] },
  blocks: [{ blockId: "p1", hash: "abc.1", gate: null, origin: null, region: "body" }],
  coreSeq: 4,
};

const configFrom = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const withCollabConfig = configFrom([
  ["STORY_COLLAB_INTERNAL_URL", BASE_URL],
  ["STORY_COLLAB_SERVICE_SECRET", SECRET],
]);

const instantSleepClock = () => {
  const now = MutableRef.make(0);
  const nanos = () => BigInt(Math.floor(MutableRef.get(now) * 1_000_000));

  return {
    [Clock.ClockTypeId]: Clock.ClockTypeId,
    unsafeCurrentTimeMillis: () => MutableRef.get(now),
    currentTimeMillis: Effect.sync(() => MutableRef.get(now)),
    unsafeCurrentTimeNanos: nanos,
    currentTimeNanos: Effect.sync(nanos),
    sleep: (duration: Duration.Duration) =>
      Effect.sync(() => {
        MutableRef.update(now, (millis) => millis + Duration.toMillis(duration));
      }),
  } satisfies Clock.Clock;
};

type Reply = (
  request: HttpClientRequest.HttpClientRequest,
  index: number,
) => Effect.Effect<Response, HttpClientError.HttpClientError>;

const respond = (status: number, body: unknown) => () =>
  Effect.succeed(Response.json(body, { status }));

const ownerUnavailable = respond(503, { retryable: true });

const stubCollab = (reply: Reply) =>
  Effect.gen(function* () {
    const sent = yield* Ref.make<ReadonlyArray<HttpClientRequest.HttpClientRequest>>([]);

    const client = HttpClient.make((request) =>
      Ref.getAndUpdate(sent, Array.append(request)).pipe(
        Effect.flatMap((previous) => reply(request, previous.length)),
        Effect.map((response) => HttpClientResponse.fromWeb(request, response)),
      ),
    );

    return {
      sent: Ref.get(sent),
      layer: StoryCollabClient.Default.pipe(
        Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
      ),
    };
  });

const sentJson = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array"
    ? JSON.parse(new TextDecoder().decode(request.body.body))
    : null;

describe("StoryCollabClient", () => {
  it.effect("posts the encoded write with the bearer secret and decodes the result", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(200, WRITE_RESULT));

      const result = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig);
      const sent = yield* collab.sent;

      expect(result).toStrictEqual(WRITE_RESULT);
      expect(
        Array.map(sent, ({ method, url, headers }) => ({
          method,
          url,
          authorization: headers.authorization,
        })),
      ).toStrictEqual([
        {
          method: "POST",
          url: `${BASE_URL}/internal/stories/${STORY_ID}/write`,
          authorization: `Bearer ${SECRET}`,
        },
      ]);
      expect(Array.map(sent, sentJson)).toStrictEqual([WRITE]);
    }),
  );

  it.effect("posts a read and decodes the result", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(200, READ_RESULT));

      const result = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.read({ storyId: STORY_ID, request: { gates: null } }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig);
      const sent = yield* collab.sent;

      expect(result).toStrictEqual(READ_RESULT);
      expect(Array.map(sent, ({ url }) => url)).toStrictEqual([
        `${BASE_URL}/internal/stories/${STORY_ID}/read`,
      ]);
      expect(Array.map(sent, sentJson)).toStrictEqual([{ gates: null }]);
    }),
  );

  it.effect("builds without collab config and fails each call as not configured", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(200, WRITE_RESULT));

      const exits = yield* Effect.gen(function* () {
        const client = yield* StoryCollabClient;

        return [
          yield* client.write({ storyId: STORY_ID, request: WRITE }).pipe(Effect.exit),
          yield* client.read({ storyId: STORY_ID, request: { gates: null } }).pipe(Effect.exit),
        ];
      }).pipe(Effect.provide(collab.layer), configFrom([]));
      const notConfigured = Exit.fail(new StoryCollabNotConfiguredError({ storyId: STORY_ID }));

      expect(Array.map(exits, (exit) => Equal.equals(exit, notConfigured))).toStrictEqual([
        true,
        true,
      ]);
      expect(yield* collab.sent).toHaveLength(0);
    }),
  );

  it.effect("fails as not configured when only the service secret is missing", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(200, WRITE_RESULT));

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(
        Effect.provide(collab.layer),
        configFrom([["STORY_COLLAB_INTERNAL_URL", BASE_URL]]),
        Effect.exit,
      );

      expect(
        Equal.equals(exit, Exit.fail(new StoryCollabNotConfiguredError({ storyId: STORY_ID }))),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(0);
    }),
  );

  it.effect("retries an unavailable owner and returns the next answer", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab((_request, index) =>
        index === 0 ? ownerUnavailable() : respond(200, WRITE_RESULT)(),
      );

      const result = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.withClock(instantSleepClock()));

      expect(result).toStrictEqual(WRITE_RESULT);
      expect(yield* collab.sent).toHaveLength(2);
    }),
  );

  it.effect("fails as unavailable after three unavailable answers", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(ownerUnavailable);

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(
        Effect.provide(collab.layer),
        withCollabConfig,
        Effect.withClock(instantSleepClock()),
        Effect.exit,
      );

      expect(
        Equal.equals(
          exit,
          Exit.fail(
            new StoryCollabUnavailableError({ storyId: STORY_ID, reason: "ownerUnavailable" }),
          ),
        ),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(3);
    }),
  );

  it.effect("retries a transport failure", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab((request, index) =>
        index === 0
          ? Effect.fail(new HttpClientError.RequestError({ request, reason: "Transport" }))
          : respond(200, READ_RESULT)(),
      );

      const result = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.read({ storyId: STORY_ID, request: { gates: null } }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.withClock(instantSleepClock()));

      expect(result).toStrictEqual(READ_RESULT);
      expect(yield* collab.sent).toHaveLength(2);
    }),
  );

  it.effect("fails as unavailable after three transport failures", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab((request) =>
        Effect.fail(new HttpClientError.RequestError({ request, reason: "Transport" })),
      );

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(
        Effect.provide(collab.layer),
        withCollabConfig,
        Effect.withClock(instantSleepClock()),
        Effect.exit,
      );

      expect(
        Equal.equals(
          exit,
          Exit.fail(new StoryCollabUnavailableError({ storyId: STORY_ID, reason: "transport" })),
        ),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(3);
    }),
  );

  it.effect("maps a missing story to not found without retrying", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(404, { _tag: "StoryNotFoundError" }));

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.exit);

      expect(
        Equal.equals(exit, Exit.fail(new StoryCollabNotFoundError({ storyId: STORY_ID }))),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(1);
    }),
  );

  it.effect("rejects a conflict without retrying", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(409, { _tag: "StoryViewConflict" }));

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.exit);

      expect(
        Equal.equals(
          exit,
          Exit.fail(new StoryCollabRejectedError({ storyId: STORY_ID, status: 409 })),
        ),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(1);
    }),
  );

  it.effect("rejects a server error without retrying", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(500, null));

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.read({ storyId: STORY_ID, request: { gates: null } }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.exit);

      expect(
        Equal.equals(
          exit,
          Exit.fail(new StoryCollabRejectedError({ storyId: STORY_ID, status: 500 })),
        ),
      ).toBe(true);
      expect(yield* collab.sent).toHaveLength(1);
    }),
  );

  it.effect("fails to decode a malformed answer without retrying", () =>
    Effect.gen(function* () {
      const collab = yield* stubCollab(respond(200, { coreSeq: -1, results: "nope" }));

      const exit = yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(Effect.provide(collab.layer), withCollabConfig, Effect.exit);

      expect(Equal.equals(exit, Exit.fail(new StoryCollabDecodeError({ storyId: STORY_ID })))).toBe(
        true,
      );
      expect(yield* collab.sent).toHaveLength(1);
    }),
  );

  it.effect("annotates spans with ids, op count and status, never the secret", () =>
    Effect.gen(function* () {
      const native = yield* Effect.tracer;
      const collab = yield* stubCollab(respond(200, WRITE_RESULT));

      const span = vi.fn((...args: Parameters<Tracer.Tracer["span"]>) => native.span(...args));
      const tracer = Tracer.make({ span, context: (f, fiber) => native.context(f, fiber) });

      yield* Effect.flatMap(StoryCollabClient, (client) =>
        client.write({ storyId: STORY_ID, request: WRITE }),
      ).pipe(
        Effect.provide(collab.layer),
        withCollabConfig,
        Effect.withTracer(tracer),
        Effect.withTracerEnabled(true),
      );

      const spans = span.mock.results
        .filter((result) => result.type === "return")
        .map(({ value }) => value);
      const writeSpan = spans.find(({ name }) => name === "stories.collab.write");
      const attributeValues = Array.flatMap(spans, ({ attributes }) => [
        ...attributes.values(),
      ]).map(String);

      expect(writeSpan?.attributes.get("story.id")).toBe(STORY_ID);
      expect(writeSpan?.attributes.get("story.collab.op_count")).toBe(1);
      expect(writeSpan?.attributes.get("story.collab.write_id")).toBe("write1");
      expect(writeSpan?.attributes.get("story.collab.status")).toBe(200);
      expect(
        spans.some(({ attributes }) => attributes.has("http.request.header.authorization")),
      ).toBe(true);
      expect(attributeValues.some((value) => value.includes(SECRET))).toBe(false);
    }),
  );
});
