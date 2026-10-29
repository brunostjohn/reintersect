import type { AgentCodingSessionEventRole } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashMap, Option } from "effect";
import { codingSessionUnits } from "./codingSession.ts";
import { StoryUnitEligibility } from "./types.ts";

const OBSERVED_AT = new Date("2026-10-20T09:00:00.000Z");

const SUGGESTION_REQUEST =
  "This is an app-generated request for a suggested next user message. The user did not write this message.\n\nYour suggestion will appear in the user's empty message composer.";

const seedSession = Effect.fn("test.units.seedCodingSession")(function* (
  roles: ReadonlyArray<AgentCodingSessionEventRole>,
  texts: ReadonlyArray<string> = [],
) {
  const db = yield* PrismaService;

  const sessionId = createId();

  yield* db.agentCodingSession.create({
    data: {
      id: sessionId,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      host: "claudeCode",
      hostSessionId: sessionId,
      repositoryFullName: "reintersect/reintersect",
      branch: "codex/heal-bot/digest-fix",
      lastEventAt: OBSERVED_AT,
    },
  });
  yield* db.agentCodingSessionEvent.createMany({
    data: Array.map(roles, (role, seq) => ({
      sessionId,
      seq,
      role,
      text: Option.getOrElse(
        Array.get(texts, seq),
        () => `The ${role} event at ${seq} about the digest fix`,
      ),
      observedAt: OBSERVED_AT,
    })),
  });

  return sessionId;
});

describe("codingSessionUnits", () => {
  it.effect(
    "counts a session from its first prompt that the agent answered",
    () =>
      Effect.gen(function* () {
        const promptOnly = yield* seedSession(["person"]);
        const answered = yield* seedSession(["person", "evidence", "agent"]);
        const agentFirst = yield* seedSession(["agent", "person"]);
        const evidenceOnly = yield* seedSession(["person", "evidence"]);

        const units = yield* codingSessionUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [promptOnly, answered, agentFirst, evidenceOnly],
        });
        const eligibility = HashMap.fromIterable(
          Array.map(units, ({ draft }) => [draft.sourceId, draft.eligibility] as const),
        );
        const unanswered = Option.some(StoryUnitEligibility.Ineligible({ reason: "unanswered" }));

        expect(units).toHaveLength(4);
        expect(HashMap.get(eligibility, promptOnly)).toStrictEqual(unanswered);
        expect(HashMap.get(eligibility, answered)).toStrictEqual(
          Option.some(StoryUnitEligibility.Eligible()),
        );
        expect(HashMap.get(eligibility, agentFirst)).toStrictEqual(unanswered);
        expect(HashMap.get(eligibility, evidenceOnly)).toStrictEqual(unanswered);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "builds the text from the prompts the person wrote, without the repository or branch",
    () =>
      Effect.gen(function* () {
        const suggested = yield* seedSession(["person", "agent"], [SUGGESTION_REQUEST]);
        const worked = yield* seedSession(
          ["person", "agent", "person", "agent", "person"],
          [
            SUGGESTION_REQUEST,
            '{"suggestion":null}',
            "<system-reminder>\nYou are operating in a git worktree.\n</system-reminder>\n\nfix the digest",
            "On it.",
            "ship it",
          ],
        );

        const units = yield* codingSessionUnits({
          organizationId: REINTERSECT_ORG_ID,
          ids: [suggested, worked],
        });
        const bySource = HashMap.fromIterable(
          Array.map(units, (unit) => [unit.draft.sourceId, unit] as const),
        );

        expect(
          Option.map(HashMap.get(bySource, suggested), ({ draft }) => draft.eligibility),
        ).toStrictEqual(Option.some(StoryUnitEligibility.Ineligible({ reason: "noPrompt" })));
        expect(Option.map(HashMap.get(bySource, worked), ({ text }) => text)).toStrictEqual(
          Option.some("fix the digest\nship it"),
        );
        expect(
          Option.map(HashMap.get(bySource, worked), ({ draft }) => draft.eligibility),
        ).toStrictEqual(Option.some(StoryUnitEligibility.Eligible()));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
