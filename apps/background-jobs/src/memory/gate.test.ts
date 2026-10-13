import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { SystemOneRequest } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRateLimitedCause,
  TypeSafeRequestError,
  type TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Random,
  Ref,
  TestClock,
} from "effect";
import {
  askMemoryGate,
  gateMemoryExtraction,
  MEMORY_GATE_RETRY_LIMIT,
  MemoryGateDecodeError,
} from "#memory/gate";
import { MEMORY_GATE_DEFAULT_MODEL, MEMORY_GATE_QUESTIONS_VERSION } from "#memory/gateQuestions";
import { memoryGateState } from "#memory/gateState";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const OWNER = { memberId: "gate-member", orgId: "gate-organization", userId: "gate-user" };
const INSERT_ID = "memory-extracted-coding_session-gate-session-7";
const INPUT_TOKENS = 90;
const OUTPUT_TOKENS = 3;

const SOURCE: MemoryExtractionSource = {
  mode: { personalExtraction: false, sourceKind: "coding_session" },
  currentDate: "2026-10-12",
  workspace: { name: "Reintersect", profile: null },
  people: [{ handle: "m1", name: "Bruno St John", isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [
    {
      handle: "r1",
      label: "reintersect/reintersect",
      defaultBranch: "dev",
      origin: "named",
      profile: null,
    },
  ],
  existingMemories: [],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-10-12T09:00:00.000Z",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "From now on run the zero tests through pnpm stack exec.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: OWNER.orgId,
    members: [{ handle: "m1", memberId: OWNER.memberId }],
    circleIds: [],
    repositoryIds: [{ handle: "r1", repositoryId: "gate-repository" }],
    memoryIds: [],
    messageIds: [
      {
        handle: "s1",
        kind: "codingSession",
        authorMemberId: OWNER.memberId,
        codingSessionId: "gate-session",
        eventId: "gate-event",
      },
    ],
  },
};

type JevAnswer = Effect.Effect<unknown, TypeSafeRequestError | TypeSafeUnavailableError>;

const codingAnswers = (repository: number, person: number) =>
  Effect.succeed({
    repository: { type: "noul", noul: repository },
    person: { type: "noul", noul: person },
  });

const overloaded = Effect.fail(
  new TypeSafeRequestError({ message: "overloaded", cause: new TypeSafeOverloadedCause() }),
);

const rateLimited = (retryAfterMs: number) =>
  Effect.fail(
    new TypeSafeRequestError({
      message: "rate limited",
      cause: new TypeSafeRateLimitedCause({ retryAfterMs: Option.some(retryAfterMs) }),
    }),
  );

const scriptedJev = (
  requests: Ref.Ref<ReadonlyArray<SystemOneRequest>>,
  answer: (call: number) => JevAnswer,
) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: (request) =>
        Ref.updateAndGet(requests, (sent) => [...sent, request]).pipe(
          Effect.flatMap((sent) => answer(sent.length)),
          Effect.map((answers) => ({
            model: "jev-test",
            answers,
            usage: { input_tokens: INPUT_TOKENS, output_tokens: OUTPUT_TOKENS },
          })),
        ) as never,
    }),
  );

const withGateConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map([["AI_MEMORY_GATE_ENABLED", "true"], ...entries])),
  );

const gate = (owner = Option.some(OWNER)) =>
  gateMemoryExtraction({ insertId: INSERT_ID, owner, source: SOURCE, trigger: "coding_session" });

const gatedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "memory_extraction_gated");
});

describe("askMemoryGate", () => {
  it.effect("asks the coding questions about the window and keeps the highest yes", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const verdict = yield* askMemoryGate({ model: "jev-pinned", modelInput: SOURCE }).pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0.2, 0.7))),
      );
      const [request] = yield* Ref.get(requests);

      expect(verdict).toMatchObject({
        probability: 0.7,
        answers: { repository: 0.2, person: 0.7 },
        usage: { inputTokens: INPUT_TOKENS, outputTokens: OUTPUT_TOKENS },
      });
      expect(request?.model).toBe("jev-pinned");
      expect(Object.keys(request?.questions ?? {})).toStrictEqual(["repository", "person"]);
      expect(request?.state).toStrictEqual(memoryGateState(SOURCE));
    }),
  );

  it.effect("fails with MemoryGateDecodeError when an asked question has no answer", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const exit = yield* askMemoryGate({ model: "jev-pinned", modelInput: SOURCE }).pipe(
        Effect.provide(
          scriptedJev(requests, () => Effect.succeed({ repository: { type: "noul", noul: 0.4 } })),
        ),
        Effect.exit,
      );

      expect(exit).toEqual(
        Exit.fail(
          new MemoryGateDecodeError({ message: "Jev's answers do not match the gate questions" }),
        ),
      );
    }),
  );
});

describe("gateMemoryExtraction", () => {
  it.effect("skips a window Jev scores below the threshold and records the decision", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0.05, 0.02))),
      );
      const events = yield* gatedEvents;

      expect(decision).toEqual({
        extract: false,
        reason: "jev_negative",
        probability: Option.some(0.05),
      });
      expect(events).toHaveLength(1);
      expect(events[0]?.distinctId).toBe(OWNER.userId);
      expect(events[0]?.properties).toMatchObject({
        $insert_id: `${INSERT_ID}-gate`,
        extract: false,
        input_tokens: INPUT_TOKENS,
        message_count: 1,
        mode: "work",
        model: MEMORY_GATE_DEFAULT_MODEL,
        output_tokens: OUTPUT_TOKENS,
        probability: 0.05,
        questions_version: MEMORY_GATE_QUESTIONS_VERSION,
        reason: "jev_negative",
        source_kind: "coding_session",
        threshold: 0.15,
        trigger: "coding_session",
      });
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("extracts a window Jev scores at or above the threshold", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0.1, 0.6))),
      );

      expect(decision).toEqual({
        extract: true,
        reason: "jev_positive",
        probability: Option.some(0.6),
      });
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("applies the threshold override and the configured model", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0.1, 0.6))),
      );
      const [request] = yield* Ref.get(requests);
      const events = yield* gatedEvents;

      expect(decision.reason).toBe("jev_negative");
      expect(request?.model).toBe("jev-next");
      expect(events[0]?.properties).toMatchObject({ model: "jev-next", threshold: 0.8 });
    }).pipe(
      withGateConfig([
        ["AI_MEMORY_GATE_THRESHOLD", "0.8"],
        ["AI_MEMORY_GATE_JEV_MODEL", "jev-next"],
      ]),
      Effect.provide(AnalyticsTestLayer),
    ),
  );

  it.effect("extracts without asking Jev when the gate is off", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0, 0))),
      );
      const events = yield* gatedEvents;

      expect(decision).toEqual({
        extract: true,
        reason: "gate_disabled",
        probability: Option.none(),
      });
      expect(yield* Ref.get(requests)).toStrictEqual([]);
      expect(events).toStrictEqual([]);
    }).pipe(
      withGateConfig([["AI_MEMORY_GATE_ENABLED", "false"]]),
      Effect.provide(AnalyticsTestLayer),
    ),
  );

  it.effect("never reads the gate tuning while the gate is off", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0, 0))),
      );

      expect(decision).toEqual({
        extract: true,
        reason: "gate_disabled",
        probability: Option.none(),
      });
      expect(yield* Ref.get(requests)).toStrictEqual([]);
    }).pipe(
      withGateConfig([
        ["AI_MEMORY_GATE_ENABLED", "false"],
        ["AI_MEMORY_GATE_THRESHOLD", "high"],
        ["AI_MEMORY_GATE_DISABLED_KINDS", "everything"],
      ]),
      Effect.provide(AnalyticsTestLayer),
    ),
  );

  it.effect("dies on a malformed threshold while the gate is on", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const exit = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0, 0))),
        Effect.exit,
      );

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      expect(yield* Ref.get(requests)).toStrictEqual([]);
    }).pipe(
      withGateConfig([["AI_MEMORY_GATE_THRESHOLD", "high"]]),
      Effect.provide(AnalyticsTestLayer),
    ),
  );

  it.effect("extracts without asking Jev when the source kind is switched off", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0, 0))),
      );

      expect(decision.reason).toBe("gate_disabled");
      expect(yield* Ref.get(requests)).toStrictEqual([]);
    }).pipe(
      withGateConfig([["AI_MEMORY_GATE_DISABLED_KINDS", "connector, coding_session"]]),
      Effect.provide(AnalyticsTestLayer),
    ),
  );

  it.effect("extracts when TypeSafe is not configured", () =>
    Effect.gen(function* () {
      const decision = yield* gate().pipe(Effect.provide(TypeSafeUnconfiguredTestLayer));

      expect(decision).toEqual({
        extract: true,
        reason: "jev_unavailable",
        probability: Option.none(),
      });
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("retries an overloaded Jev a bounded number of times, then extracts", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const fiber = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => overloaded)),
        Effect.withRandom(Random.fixed([0.5])),
        Effect.fork,
      );

      yield* TestClock.adjust("1 minute");

      const decision = yield* Fiber.join(fiber);

      expect(decision).toEqual({ extract: true, reason: "jev_failed", probability: Option.none() });
      expect(yield* Ref.get(requests)).toHaveLength(1 + MEMORY_GATE_RETRY_LIMIT);
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("waits out a short Retry-After before asking again", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const fiber = yield* gate().pipe(
        Effect.provide(
          scriptedJev(requests, (call) => (call === 1 ? rateLimited(2000) : codingAnswers(0.9, 0))),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("1 second");

      const waiting = yield* Ref.get(requests);

      yield* TestClock.adjust("2 seconds");

      const decision = yield* Fiber.join(fiber);

      expect(waiting).toHaveLength(1);
      expect(decision.reason).toBe("jev_positive");
      expect(yield* Ref.get(requests)).toHaveLength(2);
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("extracts at once when a rate limit asks for a longer wait than the gate allows", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => rateLimited(60_000))),
      );

      expect(decision.reason).toBe("jev_failed");
      expect(yield* Ref.get(requests)).toHaveLength(1);
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("extracts when Jev's answers do not decode", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate().pipe(
        Effect.provide(scriptedJev(requests, () => Effect.succeed({}))),
      );

      expect(decision).toEqual({ extract: true, reason: "jev_failed", probability: Option.none() });
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );

  it.effect("records no event for a window without an owner", () =>
    Effect.gen(function* () {
      const requests = yield* Ref.make<ReadonlyArray<SystemOneRequest>>([]);

      const decision = yield* gate(Option.none()).pipe(
        Effect.provide(scriptedJev(requests, () => codingAnswers(0.05, 0.02))),
      );

      expect(decision.extract).toBe(false);
      expect(yield* gatedEvents).toStrictEqual([]);
    }).pipe(withGateConfig([]), Effect.provide(AnalyticsTestLayer)),
  );
});
