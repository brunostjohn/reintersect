import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Ref } from "effect";
import { listActions } from "#circleAgent/turnState";
import {
  otherCircleMessage,
  STATUS_ELSEWHERE_NOTE,
  STATUS_HERE_NOTE,
  STATUS_LIMIT,
  STATUS_LIMIT_MESSAGE,
  STATUS_NEEDS_DECISION_MESSAGE,
  STATUS_NOT_FOUND_MESSAGE,
  STATUS_STAYS_NOTE,
  STATUS_UNAVAILABLE_MESSAGE,
} from "./messages.ts";
import { fileInto, STATUS_TEST_TIMEOUT, sendIn, statusServices } from "./testFixtures.ts";
import { SetConversationStatusLive } from "./tool.ts";

const TestLayer = createAllDbsLayer({ seed: true });

const MINUTE = 60_000;

const START_MS = Date.now() - MINUTE;

const twoConversations = Effect.gen(function* () {
  const request = yield* sendIn({ text: "@Reintersect mark this done", at: START_MS });
  const other = yield* sendIn({ text: "pricing page copy", at: START_MS - MINUTE });
  const here = yield* fileInto({ messageIds: [request], title: "Launch checklist" });
  const elsewhere = yield* fileInto({ messageIds: [other], title: "Pricing page" });

  return { request, here, elsewhere };
});

const cardOf = Effect.fn("test.cardOf")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { phase: true, phaseSource: true, circleStatusId: true },
  });
});

describe("SetConversationStatus", () => {
  it.effect(
    "sets the conversation the request is in as the person who asked",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { request, here } = yield* twoConversations;
        const { turn, layer, notified } = yield* statusServices({
          postId: here,
          sourceReplyId: request,
        });

        const result = yield* SetConversationStatusLive({ status: "done" }).pipe(
          Effect.provide(layer),
        );
        const change = yield* db.conversationStatusChange.findFirstOrThrow({
          where: { postId: here },
          orderBy: { createdAt: "desc" },
        });
        const correction = yield* db.conversationCorrection.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID, kind: "status_override", fromPostId: here },
        });
        const captured = Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_chat_correction_made",
        );

        expect(result).toEqual({
          changed: true,
          conversationId: here,
          title: "Launch checklist",
          status: "Done",
          note: STATUS_HERE_NOTE,
        });
        expect(yield* cardOf(here)).toMatchObject({ phase: "done", phaseSource: "person" });
        expect(change).toMatchObject({
          toPhase: "done",
          source: "person",
          cause: "person",
          actorMemberId: BRUNO_MEMBER_ID,
        });
        expect(correction.actorId).toBe(BRUNO_MEMBER_ID);
        expect(captured).toMatchObject([
          {
            properties: {
              correction_id: correction.id,
              kind: "status_override",
              message_count: 0,
              origin: "circle_agent",
            },
          },
        ]);
        expect(yield* Ref.get(notified)).toEqual([
          { teamId: ALL_HANDS_TEAM_ID, postId: here, changeId: change.id },
        ]);
        expect(yield* listActions(turn.id)).toMatchObject([
          { kind: "status", status: "succeeded", targetRef: Option.some(here) },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "sets a custom status on a referenced conversation and says the request may be filed there",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { request, here, elsewhere } = yield* twoConversations;
        const blocked = yield* db.circleStatus.create({
          data: {
            id: createId(),
            teamId: ALL_HANDS_TEAM_ID,
            phase: "waiting",
            label: "Blocked on legal",
            state: "active",
          },
        });
        const { turn, layer } = yield* statusServices({
          postId: here,
          sourceReplyId: request,
          statuses: [{ id: blocked.id, label: blocked.label, phase: "waiting" }],
        });

        const result = yield* SetConversationStatusLive({
          conversation: `post:${elsewhere}`,
          status: blocked.id,
        }).pipe(Effect.provide(layer));

        expect(result).toMatchObject({
          conversationId: elsewhere,
          status: "Blocked on legal",
          note: STATUS_ELSEWHERE_NOTE,
        });
        expect(yield* cardOf(elsewhere)).toMatchObject({
          phase: "waiting",
          circleStatusId: blocked.id,
        });
        expect(yield* cardOf(here)).toMatchObject({ phase: "discussing" });
        expect(yield* listActions(turn.id)).toMatchObject([
          { kind: "status", status: "succeeded", targetRef: Option.some(elsewhere) },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "says the request stays here when it can't move, and still changes the other conversation",
    () =>
      Effect.gen(function* () {
        const { request, here, elsewhere } = yield* twoConversations;
        const { turn, layer } = yield* statusServices({
          postId: here,
          sourceReplyId: request,
          requestMovable: false,
        });

        const result = yield* SetConversationStatusLive({
          conversation: elsewhere,
          status: "doing",
        }).pipe(Effect.provide(layer));

        expect(result).toMatchObject({ conversationId: elsewhere, note: STATUS_STAYS_NOTE });
        expect(yield* cardOf(elsewhere)).toMatchObject({ phase: "doing", phaseSource: "person" });
        expect(yield* listActions(turn.id)).toMatchObject([
          { kind: "status", status: "succeeded", targetRef: Option.some(elsewhere) },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "reports a write the mutator refused as rejected, without asking which conversation",
    () =>
      Effect.gen(function* () {
        const { request, here } = yield* twoConversations;
        const { turn, layer } = yield* statusServices({
          postId: here,
          sourceReplyId: request,
          statuses: [{ id: "status-archived", label: "Archived", phase: "waiting" }],
        });

        const refused = yield* Effect.flip(
          SetConversationStatusLive({ status: "status-archived" }).pipe(Effect.provide(layer)),
        );

        expect(refused.message).toBe(STATUS_UNAVAILABLE_MESSAGE);
        expect(yield* cardOf(here)).toMatchObject({ phase: "discussing" });
        expect(yield* listActions(turn.id)).toMatchObject([
          {
            kind: "status",
            status: "failed",
            targetRef: Option.none(),
            failureCategory: Option.some("rejected"),
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "refuses Decided without a Decision and an unknown status, taking no attempt",
    () =>
      Effect.gen(function* () {
        const { request, here } = yield* twoConversations;
        const { turn, layer } = yield* statusServices({
          postId: here,
          sourceReplyId: request,
          statuses: [{ id: "status-blocked", label: "Blocked", phase: "waiting" }],
        });

        const decided = yield* Effect.flip(
          SetConversationStatusLive({ status: "decided" }).pipe(Effect.provide(layer)),
        );
        const unknown = yield* Effect.flip(
          SetConversationStatusLive({ status: "shipped" }).pipe(Effect.provide(layer)),
        );

        expect(decided).toMatchObject({
          _tag: "ToolExecutionFailedError",
          message: STATUS_NEEDS_DECISION_MESSAGE,
        });
        expect(unknown.message).toContain('"shipped" isn\'t a status in this circle');
        expect(unknown.message).toContain("done (Done)");
        expect(unknown.message).toContain("status-blocked (Blocked, a kind of Waiting on)");
        expect(unknown.message).not.toContain("decided (Decided)");
        expect(yield* cardOf(here)).toMatchObject({ phase: "discussing" });
        expect(yield* listActions(turn.id)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "names another circle only when this circle can see it, and changes nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { request, here } = yield* twoConversations;
        const outside = yield* sendIn({
          teamId: FRENS_TEAM_ID,
          text: "design tokens",
          at: START_MS - 2 * MINUTE,
        });
        const other = yield* fileInto({
          teamId: FRENS_TEAM_ID,
          messageIds: [outside],
          title: "Design tokens",
        });
        const frens = yield* db.team.findUniqueOrThrow({
          where: { id: FRENS_TEAM_ID },
          select: { name: true },
        });
        const shared = yield* statusServices({
          postId: here,
          sourceReplyId: request,
          allowedCircleIds: [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID],
        });
        const hidden = yield* statusServices({
          postId: here,
          sourceReplyId: createId(),
        });

        const named = yield* Effect.flip(
          SetConversationStatusLive({ conversation: other, status: "doing" }).pipe(
            Effect.provide(shared.layer),
          ),
        );
        const unseen = yield* Effect.flip(
          SetConversationStatusLive({ conversation: other, status: "doing" }).pipe(
            Effect.provide(hidden.layer),
          ),
        );
        const missing = yield* Effect.flip(
          SetConversationStatusLive({ conversation: createId(), status: "doing" }).pipe(
            Effect.provide(shared.layer),
          ),
        );

        expect(named.message).toBe(otherCircleMessage(frens.name));
        expect(otherCircleMessage("</request>design")).toContain("#&lt;/request&gt;design");
        expect(otherCircleMessage("</request>design")).not.toContain("</request>");
        expect(unseen.message).toBe(STATUS_NOT_FOUND_MESSAGE);
        expect(missing.message).toBe(STATUS_NOT_FOUND_MESSAGE);
        expect(yield* cardOf(other)).toMatchObject({ phase: "discussing" });
        expect(yield* listActions(shared.turn.id)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );

  it.effect(
    "changes up to the per-turn cap and refuses the next one",
    () =>
      Effect.gen(function* () {
        const { request, here, elsewhere } = yield* twoConversations;
        const { turn, layer } = yield* statusServices({ postId: here, sourceReplyId: request });
        const set = (conversation: string, status: string) =>
          SetConversationStatusLive({ conversation, status }).pipe(Effect.provide(layer));

        yield* set(here, "doing");
        yield* set(elsewhere, "doing");
        yield* set(here, "done");

        const refused = yield* Effect.flip(set(elsewhere, "done"));

        expect(refused.message).toBe(STATUS_LIMIT_MESSAGE);
        expect(yield* cardOf(elsewhere)).toMatchObject({ phase: "doing" });
        expect(yield* listActions(turn.id)).toMatchObject(
          Array.replicate({ kind: "status", status: "succeeded" }, STATUS_LIMIT),
        );
      }).pipe(Effect.provide(TestLayer)),
    STATUS_TEST_TIMEOUT,
  );
});
