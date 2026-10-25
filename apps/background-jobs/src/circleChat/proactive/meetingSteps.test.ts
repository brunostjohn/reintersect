import type { CallSummary, CallSummaryNextStep } from "@reintersect/calls";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option, Ref, Schema, TestClock } from "effect";
import { UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import {
  detectTestLayer,
  seedChat,
  seedCircle,
  UnpromptedScheduleRecorder,
  withConfig,
} from "./detectFixtures.ts";
import { followUpMeetingSteps } from "./meetingSteps.ts";
import { hoursAgo, PROACTIVE_NOW } from "./testFixtures.ts";

const summaryWith = (nextSteps: ReadonlyArray<CallSummaryNextStep>): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing review",
  overview: { text: "The team went through the new pricing.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps,
  topics: [
    {
      title: "Pricing",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Pricing moves to seats.", cites: ["s1"] }],
    },
  ],
});

const DRAFT_SHEET = {
  text: "Draft the pricing sheet",
  owner: "reintersect",
  due: "2031-03-06",
  cites: ["s1"],
};

const BOOK_VENUE = { text: "Book the venue for the launch", owner: null, due: null, cites: ["s1"] };

const BOOK_VENUE_OWNED = { ...BOOK_VENUE, owner: "m1" };

const SEND_INVITES = { text: "Send the invites", owner: null, due: null, cites: ["s1"] };

const seedMeeting = Effect.fn("test.meetingSteps.meeting")(function* (
  agentLevel: CircleAgentLevel,
) {
  const db = yield* PrismaService;

  yield* TestClock.setTime(PROACTIVE_NOW);

  const teamId = yield* seedCircle({ visibility: "public", agentLevel });
  const { postId } = yield* seedChat({
    teamId,
    title: "Pricing review",
    lines: [{ authorId: BRUNO_MEMBER_ID, text: "Pricing review", at: hoursAgo(4) }],
  });
  const callId = createId();

  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
      title: "Pricing review",
      summary: summaryWith([DRAFT_SHEET, BOOK_VENUE]),
      summaryAt: hoursAgo(3),
    },
  });

  return { teamId, postId, callId };
});

const meetingNotes = Effect.fn("test.meetingSteps.notes")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.circleAgentNote.findMany({
    where: { anchorPostId: postId, kind: "followUp" },
    orderBy: { createdAt: "asc" },
    select: { text: true, audience: true, authorKind: true, status: true },
  });
});

const setSteps = Effect.fn("test.meetingSteps.setSteps")(function* (
  callId: string,
  nextSteps: ReadonlyArray<CallSummaryNextStep>,
) {
  const db = yield* PrismaService;

  yield* db.call.update({ where: { id: callId }, data: { summary: summaryWith(nextSteps) } });
});

interface RunFixture {
  readonly teamId: string;
  readonly postId: string;
  readonly title: string;
  readonly shared: boolean;
}

const seedRun = Effect.fn("test.meetingSteps.run")(function* ({
  teamId,
  postId,
  title,
  shared,
}: RunFixture) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: createId(),
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      title,
      initiatedFromPostId: postId,
      lastMessageAt: hoursAgo(2),
      createdAt: hoursAgo(2),
      ...(shared && { sharedWithCircles: { create: { teamId, permission: "readWrite" } } }),
    },
  });
});

const DetectionBriefSchema = Schema.Struct({ brief: Schema.String });

const scheduledBrief = Effect.fn("test.meetingSteps.brief")(function* (teamId: string) {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.findFirstOrThrow({
    where: { teamId, task: "ambient", outcome: "applied" },
    select: { output: true },
  });

  return Schema.decodeUnknownSync(DetectionBriefSchema)(row.output).brief;
});

describe("followUpMeetingSteps", () => {
  it.effect(
    "turns the steps the meeting gave Reintersect into one follow-up turn, once",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const { teamId, postId, callId } = yield* seedMeeting("medium");

        const first = yield* followUpMeetingSteps({ callId, stage: "reintersect" });
        const again = yield* followUpMeetingSteps({ callId, stage: "reintersect" });
        const calls = yield* Ref.get(recorder);

        expect([first, again]).toEqual(["scheduled", "detected"]);
        expect(yield* meetingNotes(postId)).toEqual([
          {
            text: 'After the meeting "Pricing review", people asked Reintersect to take these next steps: Draft the pricing sheet (due 2031-03-06). Do them here, or offer to.',
            audience: "circle",
            authorKind: "agent",
            status: "active",
          },
        ]);
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({
          circleId: teamId,
          anchor: UnpromptedAnchor.Thread({ postId, anchorMessageId: Option.none() }),
          origin: { _tag: "Proactive", lane: "sweep", scene: "follow_up" },
        });
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "nudges about unowned steps after people wrote in the conversation, with the runs started since",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* UnpromptedScheduleRecorder;

        const { teamId, postId, callId } = yield* seedMeeting("medium");

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId,
            postId,
            authorId: AUSTIN_MEMBER_ID,
            filing: "machine",
            content: textDocument("Thanks, good meeting"),
            createdAt: hoursAgo(1),
          },
        });
        yield* seedRun({ teamId, postId, title: "Execute: Book the venue", shared: true });
        yield* seedRun({ teamId, postId, title: "Execute: Private venue notes", shared: false });

        const nudged = yield* followUpMeetingSteps({ callId, stage: "unowned" });
        const [note] = yield* meetingNotes(postId);
        const brief = yield* scheduledBrief(teamId);

        expect(nudged).toBe("scheduled");
        expect(note?.text).toBe(
          'After the meeting "Pricing review", nobody took these next steps: Book the venue for the launch. Leave any step someone has since taken on, started or done in this conversation. Offer to take on each step still open, or ask who will.',
        );
        expect(brief).toContain(`Meeting ended: ${hoursAgo(3).toISOString()}`);
        expect(brief).toContain(
          'Run started from this conversation since the meeting: "Book the venue"',
        );
        expect(brief).not.toContain("Private venue notes");
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a step that gained an owner in the current recap and stops once none is left",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const venue = yield* seedMeeting("medium");
        const settled = yield* seedMeeting("medium");

        yield* setSteps(venue.callId, [DRAFT_SHEET, BOOK_VENUE_OWNED, SEND_INVITES]);
        yield* setSteps(settled.callId, [DRAFT_SHEET, BOOK_VENUE_OWNED]);

        const nudged = yield* followUpMeetingSteps({ callId: venue.callId, stage: "unowned" });
        const none = yield* followUpMeetingSteps({ callId: settled.callId, stage: "unowned" });
        const [note] = yield* meetingNotes(venue.postId);

        expect([nudged, none]).toEqual(["scheduled", "no_steps"]);
        expect(note?.text).toContain("nobody took these next steps: Send the invites.");
        expect(note?.text).not.toContain("Book the venue");
        expect(yield* meetingNotes(settled.postId)).toEqual([]);
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "rewrites an active note when a refreshed recap changes its steps, and leaves a done one alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* UnpromptedScheduleRecorder;

        const { postId, callId } = yield* seedMeeting("medium");

        yield* followUpMeetingSteps({ callId, stage: "unowned" });
        yield* setSteps(callId, [DRAFT_SHEET, BOOK_VENUE, SEND_INVITES]);

        const refreshed = yield* followUpMeetingSteps({ callId, stage: "unowned" });
        const [rewritten] = yield* meetingNotes(postId);

        yield* db.circleAgentNote.updateMany({
          where: { anchorPostId: postId },
          data: { status: "done", doneAt: new Date(PROACTIVE_NOW) },
        });
        yield* setSteps(callId, [DRAFT_SHEET, SEND_INVITES]);

        const afterDone = yield* followUpMeetingSteps({ callId, stage: "unowned" });

        expect([refreshed, afterDone]).toEqual(["detected", "note_done"]);
        expect(rewritten).toMatchObject({ status: "active", authorKind: "agent" });
        expect(rewritten?.text).toContain(
          "nobody took these next steps: Book the venue for the launch; Send the invites.",
        );
        expect(yield* meetingNotes(postId)).toEqual([{ ...rewritten, status: "done" }]);
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules the turn on a retry after the first schedule failed",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const { callId } = yield* seedMeeting("medium");

        const failed = yield* Effect.exit(followUpMeetingSteps({ callId, stage: "reintersect" }));
        const retried = yield* followUpMeetingSteps({ callId, stage: "reintersect" });

        expect(Exit.isFailure(failed)).toBe(true);
        expect(retried).toBe("scheduled");
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({ failingSchedules: 1 }))),
    { timeout: 60_000 },
  );

  it.effect(
    "runs a later follow-up after an earlier one was skipped",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const { callId } = yield* seedMeeting("medium");

        const skipped = yield* followUpMeetingSteps({ callId, stage: "reintersect" }).pipe(
          withConfig([["STRUCTURING_PROACTIVE_DAILY_USD_CAP", "0"]]),
        );
        const later = yield* followUpMeetingSteps({ callId, stage: "reintersect" });

        expect([skipped, later]).toEqual(["spend", "scheduled"]);
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "gives a circle at Mentions no note and no turn",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const { postId, callId } = yield* seedMeeting("mentions");

        expect(yield* followUpMeetingSteps({ callId, stage: "reintersect" })).toBe("mentions");
        expect(yield* meetingNotes(postId)).toEqual([]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a step alone once someone marks its note done",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* UnpromptedScheduleRecorder;

        const { postId, callId } = yield* seedMeeting("high");

        yield* followUpMeetingSteps({ callId, stage: "reintersect" });
        yield* db.circleAgentNote.updateMany({
          where: { anchorPostId: postId },
          data: { status: "done", doneAt: new Date(PROACTIVE_NOW) },
        });

        expect(yield* followUpMeetingSteps({ callId, stage: "reintersect" })).toBe("note_done");
        expect(yield* Ref.get(recorder)).toHaveLength(1);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );
});
