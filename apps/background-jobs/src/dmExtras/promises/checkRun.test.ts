import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Option, TestClock } from "effect";
import { PromiseDueNotification } from "#notifications/promiseDue";
import {
  CHANGE,
  captured,
  checkRow,
  checkRuns,
  doneOn,
  dueCheck,
  dueNotice,
  FRIDAY,
  inWorker,
  MINUTE,
  MONDAY,
  movedTo,
  NOW,
  notices,
  promiseRow,
  RELEASE,
  revisions,
  SAID_AT,
  SENT,
  say,
  seedPromise,
  startScript,
  TAKE_BACK,
  THANKS,
  taskLogs,
  verdict,
  writeDmPromise,
} from "./checkRunTestFixtures.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

const closedOn = (messageId: string) =>
  verdict({ verdict: "closed", evidenceMessageId: messageId, confidence: 0.9 });

const seedCirclePromise = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: "chat-commitment",
        teamId: ALL_HANDS_TEAM_ID,
        authorId: BRUNO_MEMBER_ID,
        content: textDocument("I'll send everyone the offsite notes by Friday"),
        createdAt: new Date(SAID_AT),
      },
      {
        id: "chat-release",
        teamId: ALL_HANDS_TEAM_ID,
        authorId: FABIA_MEMBER_ID,
        content: textDocument("no need for me any more, I read them in the doc"),
        createdAt: new Date(SAID_AT + 5 * MINUTE),
      },
    ],
  });

  const [created] = yield* writePromises([
    {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      counterpartMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
      text: "Send everyone the offsite notes",
      dueAt: Option.some(FRIDAY),
      source: "circleChat",
      sourceKey: promiseSourceKey("circleChat", "chat-commitment", 0),
      dmMessageId: null,
      chatMessageId: "chat-commitment",
      callId: null,
      teamId: ALL_HANDS_TEAM_ID,
      postId: null,
      pairMemberAId: null,
      pairMemberBId: null,
      confidence: 0.9,
      probable: false,
      taskLogId: null,
    },
  ]);

  return created?.id ?? "";
});

describe("a promise that still stands when it comes due", () => {
  it.effect(
    "is read once with its own line marked, then its owner gets the notice",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [verdict()]));

        const [prompt] = yield* prompts;

        expect(prompt).toContain("PROMISE [dm-commitment]");
        expect(prompt).toContain("[dm-ask]");
        expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
        expect(yield* checkRow(promiseId)).toMatchObject({
          checkKey: `${FRIDAY.getTime()}:due`,
          verdict: "stands",
          messageCount: 2,
          readThroughAt: new Date(SAID_AT + MINUTE),
          undoneAt: null,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({
            promise_id: promiseId,
            source: "dm",
            phase: "due",
            verdict: "stands",
            outcome: "stood",
            messages: 2,
          }),
        ]);

        yield* say(SENT);
        yield* check(dueCheck(promiseId, [doneOn(SENT)]));

        expect(yield* prompts).toHaveLength(1);
        expect(yield* notices).toStrictEqual([dueNotice(promiseId), dueNotice(promiseId)]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          closedEvidenceMessageId: null,
          closedKind: null,
          movedAt: null,
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("a promise its owner moved", () => {
  it.effect(
    "is re-dated on the line that moved it, and the old date never fires",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* say(CHANGE);
        yield* db.memberPromise.update({
          where: { id: promiseId },
          data: { dueNotifiedAt: new Date(NOW) },
        });
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [movedTo(CHANGE)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          text: "Send Bruno the venue shortlist",
          dueAt: MONDAY,
          sourceKey: "dm:dm-change:0",
          dmMessageId: CHANGE.id,
          statusChangedById: null,
          movedFromDueAt: FRIDAY,
          movedAt: new Date(NOW),
          closedEvidenceMessageId: null,
          dueNotifiedAt: null,
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          { kind: "revised", changeKey: "dm:dm-change", byMemberId: FABIA_MEMBER_ID },
        ]);
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "moved",
          confidence: 0.9,
          evidenceKey: "dm:dm-change",
          evidenceByMemberId: FABIA_MEMBER_ID,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "moved", outcome: "applied", messages: 3 }),
        ]);

        const recipients = (dueAt: Date) =>
          PromiseDueNotification.membersToNotify(
            { promiseId, overdue: false, dueAt: dueAt.getTime() },
            {},
          );

        expect(yield* recipients(FRIDAY)).toStrictEqual([]);
        expect(yield* recipients(MONDAY)).toStrictEqual([FABIA_MEMBER_ID]);

        yield* check({ promiseId, phase: "overdue", dueAt: FRIDAY.getTime(), answers: [] });

        expect(yield* notices).toStrictEqual([]);
        expect(yield* prompts).toHaveLength(1);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "is closed as a duplicate when the line that moved it already carries a newer promise",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(CHANGE);
        const newerId = yield* writeDmPromise({ line: CHANGE, dueAt: Option.some(MONDAY) });

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [movedTo(CHANGE)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "withdrawn",
          dueAt: FRIDAY,
          sourceKey: "dm:dm-commitment:0",
          statusChangedById: FABIA_MEMBER_ID,
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          {
            kind: "withdrawn",
            changeKey: "superseded:dm:dm-change",
            byMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(yield* promiseRow(newerId)).toMatchObject({
          status: "open",
          dueAt: MONDAY,
          sourceKey: "dm:dm-change:0",
        });
        expect(yield* captured("promise_withdrawn")).toStrictEqual([]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("a promise that was closed", () => {
  it.effect(
    "is withdrawn when its owner took it back",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(TAKE_BACK);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [closedOn(TAKE_BACK.id)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "withdrawn",
          statusChangedById: FABIA_MEMBER_ID,
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          { kind: "withdrawn", changeKey: "dm:dm-take-back", byMemberId: FABIA_MEMBER_ID },
        ]);
        expect(yield* captured("promise_withdrawn")).toStrictEqual([
          expect.objectContaining({ promise_id: promiseId, source: "dm", by: "owner" }),
        ]);
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "closed", outcome: "applied" }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "is withdrawn when the only person it was made to released it",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(RELEASE);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [closedOn(RELEASE.id)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "withdrawn",
          statusChangedById: BRUNO_MEMBER_ID,
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          { kind: "released", changeKey: "dm:dm-release", byMemberId: BRUNO_MEMBER_ID },
        ]);
        expect(yield* captured("promise_withdrawn")).toStrictEqual([
          expect.objectContaining({ by: "counterpart" }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "stays open, and its notice fires, when one of two people it was made to released it",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedCirclePromise;
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [closedOn("chat-release")]));

        const [prompt] = yield* prompts;

        expect(prompt).toContain("a team chat");
        expect(prompt).toContain("PROMISE [chat-commitment]");
        expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          statusChangedById: null,
        });
        expect(yield* revisions(promiseId)).toStrictEqual([
          {
            kind: "released",
            changeKey: "circleChat:chat-release",
            byMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "stands",
          evidenceKey: "circleChat:chat-release",
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ source: "circleChat", verdict: "stands", outcome: "stood" }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("an internal reply", () => {
  it.effect(
    "is never read for a promise that was made in the open, so it can't be cited",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const promiseId = yield* seedCirclePromise;
        const { check, prompts } = yield* startScript;
        const doneInternally = verdict({
          verdict: "done",
          evidenceMessageId: "chat-internal",
          confidence: 0.95,
        });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "chat-internal",
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("sent the notes to everyone just now"),
            createdAt: new Date(SAID_AT + 6 * MINUTE),
            internal: true,
          },
        });
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneInternally, doneInternally]));

        const [prompt] = yield* prompts;

        expect(prompt).toContain("[chat-release]");
        expect(prompt).not.toContain("chat-internal");
        expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          statusChangedById: null,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "stands", outcome: "invalid" }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("a promise that was kept", () => {
  it.effect(
    "is marked done by Reintersect when its owner shows it happened",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(SENT);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(SENT)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "done",
          statusChangedAt: new Date(NOW),
          statusChangedById: "reintersect",
          closedEvidenceSource: "dm",
          closedEvidenceMessageId: SENT.id,
          closedKind: null,
          movedAt: null,
        });
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "done",
          confidence: 0.9,
          evidenceKey: "dm:dm-sent",
          evidenceByMemberId: FABIA_MEMBER_ID,
          messageCount: 3,
        });
        expect(yield* captured("promise_done")).toStrictEqual([
          expect.objectContaining({ promise_id: promiseId, source: "dm", via: "recheck" }),
        ]);
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "done", outcome: "applied" }),
        ]);

        const [log] = yield* taskLogs(promiseId);
        const [run] = yield* checkRuns(promiseId);

        expect(log).toMatchObject({ outcome: "applied", decision: { verdict: "done" } });
        expect(
          yield* Effect.flatMap(PrismaService, (db) =>
            db.memberPromiseEvent.findMany({
              where: { promiseId, kind: "done" },
              select: {
                actorId: true,
                byReintersect: true,
                via: true,
                fromStatus: true,
                toStatus: true,
                closedEvidenceMessageId: true,
                taskLogId: true,
                checkRunId: true,
              },
            }),
          ),
        ).toStrictEqual([
          {
            actorId: "reintersect",
            byReintersect: true,
            via: "recheck",
            fromStatus: "open",
            toStatus: "done",
            closedEvidenceMessageId: SENT.id,
            taskLogId: log?.id ?? null,
            checkRunId: expect.any(String),
          },
        ]);
        expect(run).toMatchObject({ verdict: "done", modelVerdict: "done", taskLogId: log?.id });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "is marked done when the person it was made to confirms it",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(THANKS);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(THANKS)]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "done",
          statusChangedById: "reintersect",
        });
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "done",
          evidenceKey: "dm:dm-thanks",
          evidenceByMemberId: BRUNO_MEMBER_ID,
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("a line that never was a promise", () => {
  it.effect(
    "is dropped by Reintersect with the reason, and nobody is notified",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [verdict({ verdict: "not_a_promise", kind: "joke" })]));

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "dropped",
          statusChangedById: "reintersect",
          closedEvidenceSource: null,
          closedEvidenceMessageId: null,
          closedKind: "joke",
        });
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "notPromise",
          kind: "joke",
          confidence: 0.95,
          evidenceKey: null,
          evidenceByMemberId: null,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "not_a_promise", outcome: "applied" }),
        ]);
        expect(yield* captured("promise_done")).toStrictEqual([]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("an offer that was turned down", () => {
  it.effect(
    "is removed with the line that turned it down",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(RELEASE);
        yield* TestClock.setTime(NOW);
        yield* check(
          dueCheck(promiseId, [
            verdict({
              verdict: "not_a_promise",
              kind: "conditional",
              evidenceMessageId: RELEASE.id,
            }),
          ]),
        );

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "dropped",
          statusChangedById: "reintersect",
          closedEvidenceSource: "dm",
          closedEvidenceMessageId: RELEASE.id,
          closedKind: "conditional",
        });
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "notPromise",
          kind: "conditional",
          evidenceKey: "dm:dm-release",
          evidenceByMemberId: BRUNO_MEMBER_ID,
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("an undated promise", () => {
  it.effect(
    "is read once, then only on a day when something new was said, and never notifies",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.none());
        const { check, prompts } = yield* startScript;
        const idle = (day: string, answers: ReadonlyArray<unknown>) =>
          check({ promiseId, phase: "idle", dueAt: null, answers, day });

        yield* TestClock.setTime(NOW);
        yield* idle("2026-10-14", [verdict()]);
        yield* idle("2026-10-14", [verdict()]);
        yield* idle("2026-10-15", [verdict()]);

        expect(yield* prompts).toHaveLength(1);
        expect(yield* checkRow(promiseId)).toMatchObject({
          checkKey: "idle:2026-10-15",
          verdict: "stands",
          messageCount: 2,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ phase: "idle", verdict: "stands", outcome: "stood" }),
        ]);

        yield* say(SENT);
        yield* idle("2026-10-16", [doneOn(SENT)]);

        expect(yield* prompts).toHaveLength(2);
        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "done",
          statusChangedById: "reintersect",
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});
