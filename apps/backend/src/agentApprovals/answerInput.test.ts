import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  putMcpInputRequest,
  RedisClientService,
  readMcpInputResolution,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option, Ref, TestClock } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import {
  AgentToolInputInvalidError,
  AgentToolInputNotFoundError,
  AgentToolInputNotRequesterError,
} from "./errors";
import { AgentApprovalsRPCLive } from "./handlers";
import { AgentApprovalsRPC } from "./rpc";

const REQUEST_ID = "input-request-1";

const NOW = 2_000_000;

const answer = AgentApprovalsRPC.accessHandler("AnswerAgentToolInput").pipe(
  Effect.provide(AgentApprovalsRPCLive),
);

const actingAs = (memberId: string, userId: string) =>
  Layer.succeed(CurrentOrgAndMember, {
    member: { id: memberId, userId, organizationId: REINTERSECT_ORG_ID, role: "member" },
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    user: { id: userId, email: `${memberId}@reintersect.test` },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
  } as never);

const BRUNO = actingAs(BRUNO_MEMBER_ID, BRUNO_USER_ID);

const AUSTIN = actingAs(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

const makeRedis = Effect.gen(function* () {
  const store = yield* Ref.make(new Map<string, string>());
  const signals = yield* Ref.make<ReadonlyArray<string>>([]);

  const redis = {
    get: (key: string) => Effect.map(Ref.get(store), (values) => values.get(key) ?? null),
    set: (key: string, value: string) =>
      Ref.update(store, (values) => new Map(values).set(key, value)).pipe(Effect.as(true)),
    setIfAbsent: (key: string, value: string) =>
      Ref.modify(store, (values) =>
        values.has(key) ? [false, values] : [true, new Map(values).set(key, value)],
      ),
    oneShot: (id: string) => ({
      id,
      await: Effect.never,
      send: Ref.update(signals, (ids) => [...ids, id]),
    }),
  };

  return { signals, layer: Layer.succeed(RedisClientService, redis as never) };
});

const seedRequest = (expiresAt = NOW + 60_000) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW);
    yield* putMcpInputRequest({
      requestId: REQUEST_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationId: "input-chat",
      toolCallId: "call-1",
      connectorId: "connector-linear",
      requests: [
        {
          key: "details",
          method: "elicitation/create",
          mode: "form",
          message: "Which project?",
          requestedSchema: {
            type: "object",
            properties: { project: { type: "string", enum: ["web", "api"] } },
            required: ["project"],
          },
        },
      ],
      createdAt: NOW - 4000,
      expiresAt,
    });
  });

const answerAs = (
  member: Layer.Layer<CurrentOrgAndMember>,
  payload: Parameters<Effect.Effect.Success<typeof answer>>[0],
) =>
  Effect.flatMap(answer, (handler) => handler(payload, Headers.empty)).pipe(Effect.provide(member));

const resolvedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter(({ event }) => event === "agent_tool_input_resolved");
});

describe("answering an MCP input request", () => {
  it.effect("records the turn member's answers once and wakes the turn", () =>
    Effect.gen(function* () {
      const { signals, layer } = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedRequest();

        const first = yield* answerAs(BRUNO, {
          requestId: REQUEST_ID,
          action: "accept",
          answers: { details: { project: "web" } },
        });
        const again = yield* answerAs(BRUNO, { requestId: REQUEST_ID, action: "decline" });

        expect(first).toEqual({ requestId: REQUEST_ID, status: "Answered" });
        expect(again).toEqual({ requestId: REQUEST_ID, status: "Answered" });
        expect(yield* readMcpInputResolution(REQUEST_ID)).toEqual(
          Option.some({ _tag: "Answered", answers: { details: { project: "web" } } }),
        );
        expect(yield* Ref.get(signals)).toEqual([REQUEST_ID]);
        expect(yield* resolvedEvents).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              request_id: REQUEST_ID,
              connector_id: "connector-linear",
              resolution: "answered",
              ended_by: "member",
              field_count: 1,
              wait_ms: 4000,
            }),
          }),
        ]);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("lets the member skip the request", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedRequest();

        expect(yield* answerAs(BRUNO, { requestId: REQUEST_ID, action: "decline" })).toEqual({
          requestId: REQUEST_ID,
          status: "Declined",
        });
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("rejects answers that do not match the requested fields", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedRequest();

        const exit = yield* answerAs(BRUNO, {
          requestId: REQUEST_ID,
          action: "accept",
          answers: { details: { project: "mobile" } },
        }).pipe(Effect.exit);

        expect(exit).toEqual(
          Exit.fail(
            new AgentToolInputInvalidError({
              requestId: REQUEST_ID,
              issues: [{ key: "details", field: "project", problem: "choice" }],
            }),
          ),
        );
        expect(yield* readMcpInputResolution(REQUEST_ID)).toEqual(Option.none());
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("only lets the member who started the turn answer", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedRequest();

        const exit = yield* answerAs(AUSTIN, { requestId: REQUEST_ID, action: "decline" }).pipe(
          Effect.exit,
        );

        expect(exit).toEqual(
          Exit.fail(new AgentToolInputNotRequesterError({ requestId: REQUEST_ID })),
        );
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("reports a request past its deadline as expired and an unknown one as not found", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedRequest(NOW - 1);

        const late = yield* answerAs(BRUNO, { requestId: REQUEST_ID, action: "decline" });
        const unknown = yield* answerAs(BRUNO, { requestId: "missing", action: "decline" }).pipe(
          Effect.exit,
        );

        expect(late).toEqual({ requestId: REQUEST_ID, status: "Expired" });
        expect(unknown).toEqual(
          Exit.fail(new AgentToolInputNotFoundError({ requestId: "missing" })),
        );
        expect(yield* resolvedEvents).toEqual([]);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
