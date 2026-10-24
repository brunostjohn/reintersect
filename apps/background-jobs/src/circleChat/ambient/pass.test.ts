import type { CircleAgentLevel } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { MeilisearchTest } from "@reintersect/effect/test";
import { Array, Effect, Option, Order, Ref, Schema, TestClock } from "effect";
import { UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import {
  seedChat,
  seedCircle,
  UnpromptedScheduleRecorder,
  withConfig,
} from "#circleChat/proactive/detectFixtures";
import { hoursAgo, seedProactive } from "#circleChat/proactive/testFixtures";
import { AmbientPassOutputSchema } from "./log.ts";
import {
  AMBIENT_NOW,
  AMBIENT_TEST_TIMEOUT,
  AmbientJevStates,
  ambientRows,
  ambientTestLayer,
  jevAnswers,
  mentioningReintersect,
  runPass,
  secondsAgo,
  seedAgentMessage,
  seedInstruction,
  seedMessage,
  seedUsablePool,
} from "./testFixtures.ts";

const QUIET_JEV = ambientTestLayer(() => Effect.succeed(jevAnswers({})));

const ownRows = (teamId: string) =>
  Effect.map(
    ambientRows(teamId),
    Array.filter(({ promptName }) => promptName === "ambient_jev"),
  );

const passOutput = (output: unknown) => Schema.decodeUnknownSync(AmbientPassOutputSchema)(output);

const chatCircle = Effect.fn("test.ambient.circle")(function* (agentLevel: CircleAgentLevel) {
  yield* TestClock.setTime(AMBIENT_NOW);

  return yield* seedCircle({ visibility: "public", agentLevel });
});

const conversation = Effect.fn("test.ambient.conversation")(function* (
  teamId: string,
  title: string,
) {
  return yield* seedChat({
    teamId,
    title,
    lines: [{ authorId: BRUNO_MEMBER_ID, text: title, at: secondsAgo(60) }],
  });
});

describe("runAmbientPass gates", () => {
  it.effect(
    "stops at the kill switch, a Mentions circle and a missing pool before asking Jev",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;
        const meilisearch = yield* MeilisearchTest;

        const mentions = yield* chatCircle("mentions");
        const high = yield* chatCircle("high");

        yield* conversation(mentions, "How do I roll back a deploy?");
        yield* conversation(high, "How do I roll back a deploy?");

        const noPool = yield* runPass(high);

        yield* seedUsablePool;

        const killed = yield* runPass(high).pipe(withConfig([["CIRCLE_AGENT_PROACTIVE", "false"]]));
        const quietCircle = yield* runPass(mentions);

        expect([killed, quietCircle, noPool]).toMatchObject([
          { _tag: "Closed", reason: "disabled" },
          { _tag: "Closed", reason: "mentions" },
          { _tag: "Closed", reason: "pool" },
        ]);
        expect(yield* Ref.get(states)).toEqual([]);
        expect(yield* ambientRows(high)).toEqual([]);
        expect(yield* ambientRows(mentions)).toEqual([]);
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "logs one budget row when the workspace is out of Jev calls, and asks nothing",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("medium");

        yield* seedUsablePool;
        yield* conversation(teamId, "How do I roll back a deploy?");

        const result = yield* runPass(teamId).pipe(
          withConfig([["AMBIENT_JEV_DAILY_CALLS_CAP", "0"]]),
        );
        const rows = yield* ambientRows(teamId);

        expect(result).toMatchObject({ _tag: "Logged", verdict: "budget" });
        expect(yield* Ref.get(states)).toEqual([]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ pass: "ambient", promptName: "ambient_jev", postIds: [] });
        expect(passOutput(rows[0]?.output)).toMatchObject({
          verdict: "budget",
          reason: "jev_calls",
          level: "medium",
          conversations: [],
        });
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );
});

describe("runAmbientPass before Jev", () => {
  it.effect(
    "stops before Jev when the workspace has the agent turned off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;
        yield* conversation(teamId, "How do I roll back a deploy?");
        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { metadata: JSON.stringify({ e2eWorkerFlagsOn: ["circle-chat"] }) },
        });

        const result = yield* runPass(teamId).pipe(withConfig([["IN_PLAYWRIGHT", "true"]]));

        expect(result).toMatchObject({ _tag: "Closed", reason: "agent_off" });
        expect(yield* Ref.get(states)).toEqual([]);
        expect(yield* ambientRows(teamId)).toEqual([]);
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "logs a budget row and asks Jev nothing once the circle has used its daily posts",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("low");

        yield* seedUsablePool;
        yield* seedProactive({ at: hoursAgo(5), teamId });
        yield* seedProactive({ at: hoursAgo(3), teamId });
        yield* conversation(teamId, "How do I roll back a deploy?");

        const result = yield* runPass(teamId);
        const rows = yield* ownRows(teamId);

        expect(result).toMatchObject({ _tag: "Logged", verdict: "budget" });
        expect(yield* Ref.get(states)).toEqual([]);
        expect(rows).toHaveLength(1);
        expect(passOutput(rows[0]?.output)).toMatchObject({
          verdict: "budget",
          reason: "circle_posts",
          level: "low",
          conversations: [],
        });
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "asks Jev nothing about a conversation Reintersect spoke in a few minutes ago",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;

        const { postId } = yield* conversation(teamId, "How do I roll back a deploy?");

        yield* seedProactive({ at: new Date(AMBIENT_NOW - 20 * 60_000), teamId, postId });

        const result = yield* runPass(teamId);

        expect(result).toMatchObject({ _tag: "Quiet" });
        expect(yield* Ref.get(states)).toEqual([]);
        expect(yield* ownRows(teamId)).toEqual([]);
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );
});

describe("runAmbientPass window", () => {
  it.effect(
    "reads only filed person messages that don't already wake the agent or come from an import",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;

        const { postId } = yield* seedChat({
          teamId,
          title: "Deploys",
          lines: [{ authorId: FABIA_MEMBER_ID, text: "Deploy went out", at: secondsAgo(600) }],
        });
        const agentReply = yield* seedAgentMessage({
          teamId,
          postId,
          at: secondsAgo(300),
          text: "The deploy log is in the release channel",
        });
        const question = yield* seedMessage({
          teamId,
          postId,
          authorId: BRUNO_MEMBER_ID,
          at: secondsAgo(50),
          text: "How do I roll back a deploy?",
        });

        yield* seedMessage({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(40),
          content: mentioningReintersect("can you check the deploy log"),
        });
        yield* seedMessage({
          teamId,
          postId,
          authorId: FABIA_MEMBER_ID,
          at: secondsAgo(30),
          text: "Thanks, found it",
          replyToMessageId: agentReply,
        });
        yield* seedMessage({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(20),
          text: "Imported from Slack",
          saidAt: secondsAgo(90_000),
        });
        yield* seedMessage({
          teamId,
          postId: null,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(10),
          text: "Not filed yet",
        });

        const result = yield* runPass(teamId);
        const [state] = yield* Ref.get(states);
        const rows = yield* ambientRows(teamId);

        expect(result).toMatchObject({ _tag: "Logged", verdict: "below" });
        expect(
          Array.filterMap(state?.latest ?? [], (entry) =>
            entry.new ? Option.some(entry.text) : Option.none(),
          ),
        ).toEqual(["How do I roll back a deploy?"]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          pass: "ambient",
          promptName: "ambient_jev",
          postIds: [postId],
          messageIds: [question],
        });
        expect(passOutput(rows[0]?.output)).toMatchObject({
          verdict: "below",
          level: "high",
          conversations: [
            {
              postId,
              anchorMessageId: question,
              newMessages: 1,
              accepted: false,
              failure: null,
            },
          ],
        });
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "asks Jev about at most the two busiest conversations, with the circle's instructions",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;
        yield* seedInstruction(teamId, "Answer deploy questions here without waiting");

        const busiest = yield* conversation(teamId, "Busiest");
        const busy = yield* conversation(teamId, "Busy");

        yield* conversation(teamId, "Quiet");
        yield* seedMessage({
          teamId,
          postId: busiest.postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(30),
        });
        yield* seedMessage({
          teamId,
          postId: busiest.postId,
          authorId: FABIA_MEMBER_ID,
          at: secondsAgo(20),
        });
        yield* seedMessage({
          teamId,
          postId: busy.postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(10),
        });

        yield* runPass(teamId);

        const asked = yield* Ref.get(states);

        expect(
          Array.sort(
            Array.map(asked, ({ conversation: { title } }) => title),
            Order.string,
          ),
        ).toEqual(["Busiest", "Busy"]);
        expect(Array.map(asked, ({ instructions }) => instructions)).toEqual([
          ["Answer deploy questions here without waiting"],
          ["Answer deploy questions here without waiting"],
        ]);
      }).pipe(Effect.provide(QUIET_JEV)),
    AMBIENT_TEST_TIMEOUT,
  );
});

describe("runAmbientPass outcomes", () => {
  it.effect(
    "hands an incident to detection anchored on the latest person message, and logs no look",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;

        const { postId } = yield* conversation(teamId, "Exports look slow");
        const latest = yield* seedMessage({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(15),
          text: "Exports are failing for Acme since this morning",
        });
        const result = yield* runPass(teamId);
        const calls = yield* Ref.get(recorder);
        const rows = yield* ambientRows(teamId);

        expect(result).toMatchObject({
          _tag: "Detected",
          look: { signal: "incident", act: "incident" },
          result: { _tag: "Scheduled", scene: "triage" },
        });
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          circleId: teamId,
          anchor: UnpromptedAnchor.Thread({ postId, anchorMessageId: Option.some(latest) }),
          origin: { _tag: "Proactive", lane: "ambient", anchorMessageId: latest },
          connectionMemberId: Option.some(AUSTIN_MEMBER_ID),
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          pass: "ambient",
          promptName: "proactive_detection",
          requestKey: `ambient-incident-${postId}-${latest}`,
          output: { verdict: "scheduled" },
        });
        expect(yield* ownRows(teamId)).toEqual([]);
      }).pipe(
        Effect.provide(ambientTestLayer(() => Effect.succeed(jevAnswers({ incident: 0.97 })))),
      ),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "hands a message meant for Reintersect to detection as an ask, with no connection member",
    () =>
      Effect.gen(function* () {
        const teamId = yield* chatCircle("medium");

        yield* seedUsablePool;

        const { postId, messageIds } = yield* conversation(
          teamId,
          "Reintersect, can you pull last week's release notes?",
        );
        const result = yield* runPass(teamId);
        const anchor = Array.headNonEmpty(messageIds);

        expect(result).toMatchObject({
          _tag: "Detected",
          look: { signal: "to_agent", act: "ask" },
        });
        expect(Array.map(yield* ambientRows(teamId), ({ requestKey }) => requestKey)).toEqual([
          `ambient-ask-${postId}-${anchor}`,
        ]);
        expect(yield* ownRows(teamId)).toEqual([]);
      }).pipe(
        Effect.provide(ambientTestLayer(() => Effect.succeed(jevAnswers({ to_agent: 0.9 })))),
      ),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "logs below when someone already handled it, at the circle's level",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const teamId = yield* chatCircle("low");

        yield* seedUsablePool;
        yield* conversation(teamId, "How do I roll back a deploy?");

        const result = yield* runPass(teamId);
        const rows = yield* ownRows(teamId);

        expect(result).toMatchObject({ _tag: "Logged", verdict: "below" });
        expect(yield* Ref.get(recorder)).toEqual([]);
        expect(passOutput(rows[0]?.output)).toMatchObject({
          verdict: "below",
          reason: "below_threshold",
          level: "low",
          thresholds: { look: 0.85, handledMax: 0.2, socialMax: 0.2 },
          conversations: [
            {
              answers: {
                ask: 0.95,
                revisit: 0.05,
                incident: 0.05,
                to_agent: 0.05,
                handled: 0.3,
                social: 0.05,
              },
              accepted: false,
            },
          ],
        });
      }).pipe(
        Effect.provide(
          ambientTestLayer(() => Effect.succeed(jevAnswers({ ask: 0.95, handled: 0.3 }))),
        ),
      ),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "logs jev_failed when Jev can't answer, and still counts the call",
    () =>
      Effect.gen(function* () {
        const states = yield* AmbientJevStates;

        const teamId = yield* chatCircle("high");

        yield* seedUsablePool;

        const { postId } = yield* conversation(teamId, "How do I roll back a deploy?");
        const result = yield* runPass(teamId);
        const rows = yield* ownRows(teamId);
        const capped = yield* runPass(teamId).pipe(
          withConfig([["AMBIENT_JEV_DAILY_CALLS_CAP", "1"]]),
        );

        expect(result).toMatchObject({ _tag: "Logged", verdict: "jev_failed" });
        expect(yield* Ref.get(states)).toHaveLength(1);
        expect(passOutput(rows[0]?.output)).toMatchObject({
          verdict: "jev_failed",
          reason: "TypeSafeUnavailableError",
          conversations: [{ postId, answers: null, failure: "TypeSafeUnavailableError" }],
        });
        expect(capped).toMatchObject({ _tag: "Logged", verdict: "budget" });
      }).pipe(
        Effect.provide(
          ambientTestLayer(() =>
            Effect.fail(new TypeSafeUnavailableError({ message: "TypeSafe is down" })),
          ),
        ),
      ),
    AMBIENT_TEST_TIMEOUT,
  );
});
