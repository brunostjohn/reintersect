import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { loadFeedContext } from "./context.ts";
import { dmMessageRecords } from "./dmMessageFeed.ts";
import { dmPairStateRecords } from "./dmPairStateFeed.ts";
import { dmTaskRecords } from "./dmTaskFeed.ts";
import { promiseEventRecords } from "./promiseEventFeed.ts";
import { personKey } from "./pseudonymise.ts";
import { DELETED } from "./redact.ts";
import {
  DAY_BEFORE,
  DAY_NOON,
  EXPORT_DAY,
  EXPORT_SECRET,
  exportScopeFor,
  pageIds,
} from "./testFixtures.ts";

const testLayer = createAllDbsLayer({ seed: true });

const LIVE_TEXT = "Fabia, I'll send the deck to fabia@example.com by Friday";

const page = pageIds;

const person = (id: string) =>
  personKey({ secret: EXPORT_SECRET, organizationId: REINTERSECT_ORG_ID, id });

const context = loadFeedContext({ scope: exportScopeFor(), secret: EXPORT_SECRET });

interface DmSeed {
  readonly id: string;
  readonly text: string;
  readonly createdAt: Date;
}

const seedDm = Effect.fn("test.export.seedDm")(function* ({ id, text, createdAt }: DmSeed) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: {
      id,
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: textDocument(text),
      createdAt,
    },
  });
});

const TASK_BASE = {
  organizationId: REINTERSECT_ORG_ID,
  task: "promise",
  source: "dm" as const,
  pass: "promise",
  requestKey: `structure-dm-pair-${BRUNO_MEMBER_ID}:${FABIA_MEMBER_ID}-1-promise`,
  pairMemberAId: BRUNO_MEMBER_ID,
  pairMemberBId: FABIA_MEMBER_ID,
  provider: "openrouter",
  model: "openai/gpt-6-luna",
  promptName: "dm_extras_promise",
  promptVersion: "test",
  contractVersion: "test",
  privacy: true,
  outcome: "applied" as const,
  createdAt: DAY_NOON,
};

const EVENT_BASE = {
  organizationId: REINTERSECT_ORG_ID,
  source: "dm" as const,
  sourceKey: "dm:dm-native:0",
  ownerMemberId: BRUNO_MEMBER_ID,
  counterpartMemberIds: [FABIA_MEMBER_ID],
  createdAt: DAY_NOON,
};

const seedDmExport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedDm({ id: "dm-native", text: LIVE_TEXT, createdAt: DAY_NOON });
  yield* seedDm({ id: "dm-imported", text: "From Slack", createdAt: DAY_NOON });
  yield* seedDm({ id: "dm-deleted", text: "Forget I said that", createdAt: DAY_NOON });
  yield* seedDm({ id: "dm-yesterday", text: "Yesterday's line", createdAt: DAY_BEFORE });

  const chatImport = yield* db.chatImport.create({
    data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
    select: { id: true },
  });

  yield* db.chatImportDirectMessage.create({
    data: {
      id: "slack-dm-1",
      importId: chatImport.id,
      sourceDmId: "D1",
      fromSourceUserId: "U1",
      toSourceUserId: "U2",
      sourceMessageId: "1.0",
      plainText: "From Slack",
      reactions: [],
      createdAt: DAY_NOON,
      materializedMessageId: "dm-imported",
    },
  });
  yield* db.structuringTombstone.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "dmMessage",
      entityId: "dm-deleted",
      deletedAt: DAY_NOON,
    },
  });
  yield* db.dmTaskLog.createMany({
    data: [
      {
        ...TASK_BASE,
        id: "task-native",
        messageIds: ["dm-native"],
        aliases: { P1: "promise-live" },
        input: {
          source: "dm",
          people: { [BRUNO_MEMBER_ID]: "Bruno", [FABIA_MEMBER_ID]: "Fabia" },
          targets: [{ message: { id: "dm-native", authorId: BRUNO_MEMBER_ID, text: LIVE_TEXT } }],
        },
        firstOutput: { promises: [], withdrawals: [] },
        output: { promises: [], withdrawals: [] },
      },
      { ...TASK_BASE, id: "task-deleted", messageIds: ["dm-native", "dm-deleted"], input: {} },
      { ...TASK_BASE, id: "task-imported", messageIds: ["dm-imported"], input: {} },
      {
        ...TASK_BASE,
        id: "task-alias-gone",
        messageIds: ["dm-native"],
        aliases: { P1: "promise-gone" },
        input: {},
      },
      {
        ...TASK_BASE,
        id: "task-yesterday",
        messageIds: ["dm-native"],
        input: {},
        createdAt: DAY_BEFORE,
      },
    ],
  });
  yield* db.memberPromiseEvent.createMany({
    data: [
      {
        ...EVENT_BASE,
        id: "event-created",
        promiseId: "promise-live",
        kind: "created",
        byReintersect: true,
        toStatus: "open",
        lineMessageId: "dm-native",
        text: "Send the deck to Fabia",
        taskLogId: "task-native",
      },
      {
        ...EVENT_BASE,
        id: "event-gone",
        promiseId: "promise-gone",
        kind: "created",
        byReintersect: true,
        lineMessageId: "dm-deleted",
        text: "Forget it",
      },
    ],
  });
  yield* db.memberPromiseRevision.create({
    data: {
      id: "revision-live",
      promiseId: "promise-live",
      organizationId: REINTERSECT_ORG_ID,
      source: "dm",
      kind: "revised",
      changeKey: "dm:dm-native",
      byMemberId: BRUNO_MEMBER_ID,
      previousSourceKey: "dm:dm-native:0",
      previousText: "Send the deck to Fabia",
      text: "Send the deck to Fabia on Monday",
      confidence: 0.9,
      extractorVersion: "test",
      createdAt: DAY_NOON,
    },
  });
  yield* db.memberPromiseCheckRun.create({
    data: {
      id: "check-live",
      promiseId: "promise-live",
      organizationId: REINTERSECT_ORG_ID,
      source: "dm",
      lineMessageId: "dm-native",
      checkKey: "due:1",
      verdict: "stands",
      modelVerdict: "moved",
      confidence: 0.6,
      readThroughAt: DAY_NOON,
      messageCount: 2,
      extractorVersion: "test",
      checkedAt: DAY_NOON,
      createdAt: DAY_NOON,
    },
  });
  yield* db.dmPairStateRun.createMany({
    data: [
      {
        id: "run-live",
        organizationId: REINTERSECT_ORG_ID,
        memberAId: BRUNO_MEMBER_ID,
        memberBId: FABIA_MEMBER_ID,
        revision: 1,
        source: "machine",
        messageIds: ["dm-native"],
        waitingOnMemberIds: [FABIA_MEMBER_ID],
        agreedStatement: "Fabia ships the deck on Tuesday",
        createdAt: DAY_NOON,
      },
      {
        id: "run-deleted",
        organizationId: REINTERSECT_ORG_ID,
        memberAId: BRUNO_MEMBER_ID,
        memberBId: FABIA_MEMBER_ID,
        revision: 2,
        source: "machine",
        messageIds: ["dm-native", "dm-deleted"],
        createdAt: DAY_NOON,
      },
    ],
  });
});

describe("structuring export DM feeds", () => {
  it.effect("exports every DM row, imported ones included, and leaves out deleted DMs", () =>
    Effect.gen(function* () {
      yield* seedDmExport;

      expect(yield* page("dm-messages")).toEqual(
        expect.arrayContaining(["dm-native", "dm-imported", "dm-yesterday"]),
      );
      expect(yield* page("dm-messages")).not.toContain("dm-deleted");
      expect(yield* page("dm-tasks")).toEqual(
        expect.arrayContaining([
          "task-alias-gone",
          "task-deleted",
          "task-imported",
          "task-native",
          "task-yesterday",
        ]),
      );
      expect(yield* page("promise-events")).toEqual(
        expect.arrayContaining([
          "c:check-live",
          "e:event-created",
          "e:event-gone",
          "r:revision-live",
        ]),
      );
      expect(yield* page("dm-pair-states")).toEqual(
        expect.arrayContaining(["run-deleted", "run-live"]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports no DM rows from an organisation that opted out", () =>
    Effect.gen(function* () {
      yield* seedDmExport;

      for (const feed of ["dm-messages", "dm-tasks", "promise-events", "dm-pair-states"] as const) {
        expect(yield* page(feed, { optOuts: [REINTERSECT_ORG_ID] })).toEqual([]);
        expect(
          Array.intersection(yield* page(feed, { organizationId: SANDBOX_ORG_ID }), [
            "dm-native",
            "task-native",
            "e:event-created",
            "run-live",
          ]),
        ).toEqual([]);
      }
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("redacts deleted lines inside DM rows instead of dropping the rows", () =>
    Effect.gen(function* () {
      yield* seedDmExport;

      const feedContext = yield* context;
      const tasks = yield* dmTaskRecords(["task-deleted", "task-alias-gone"], feedContext);
      const events = yield* promiseEventRecords(["e:event-gone"], feedContext);
      const [run] = yield* dmPairStateRecords(["run-deleted"], feedContext);

      expect(tasks).toMatchObject([
        { id: "task-deleted", messageIds: ["dm-native", DELETED], input: null, redacted: true },
        { id: "task-alias-gone", input: null, redacted: true },
      ]);
      expect(events).toMatchObject([{ id: "e:event-gone", lineMessageId: DELETED, text: DELETED }]);
      expect(run).toMatchObject({ id: "run-deleted", messageIds: ["dm-native", DELETED] });
      expect(JSON.stringify([tasks, events, run])).not.toContain("Forget");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pseudonymises people, names and emails in every DM record", () =>
    Effect.gen(function* () {
      yield* seedDmExport;

      const feedContext = yield* context;
      const [message] = yield* dmMessageRecords(["dm-native"], feedContext);
      const [task] = yield* dmTaskRecords(["task-native"], feedContext);
      const events = yield* promiseEventRecords(
        ["c:check-live", "e:event-created", "r:revision-live"],
        feedContext,
      );
      const [run] = yield* dmPairStateRecords(["run-live"], feedContext);

      expect(message).toMatchObject({
        id: "dm-native",
        authorId: person(BRUNO_MEMBER_ID),
        pair: [person(BRUNO_MEMBER_ID), person(FABIA_MEMBER_ID)],
      });
      expect(message?.text).toMatch(/^Person \d+, I'll send the deck to \[email\] by Friday$/u);
      expect(message?.window).toBe(
        `dm:${person(BRUNO_MEMBER_ID)}:${person(FABIA_MEMBER_ID)}:${EXPORT_DAY}`,
      );
      expect(task).toMatchObject({
        id: "task-native",
        task: "promise",
        outcome: "applied",
        aliases: { P1: "promise-live" },
        pair: [person(BRUNO_MEMBER_ID), person(FABIA_MEMBER_ID)],
        window: message?.window,
      });
      expect(events).toMatchObject([
        { id: "c:check-live", event: "checked", verdict: "stands", modelVerdict: "moved" },
        {
          id: "e:event-created",
          event: "created",
          actorId: "reintersect",
          ownerId: person(BRUNO_MEMBER_ID),
          counterpartIds: [person(FABIA_MEMBER_ID)],
          taskLogId: "task-native",
        },
        { id: "r:revision-live", event: "revised", actorId: person(BRUNO_MEMBER_ID) },
      ]);
      expect(run).toMatchObject({
        id: "run-live",
        waitingOn: [person(FABIA_MEMBER_ID)],
        window: message?.window,
      });
      expect(run?.agreedStatement).toMatch(/^Person \d+ ships the deck on Tuesday$/u);

      const exported = JSON.stringify([message, task, events, run]);

      for (const leaked of [BRUNO_MEMBER_ID, FABIA_MEMBER_ID, "Bruno", "Fabia", "@example.com"]) {
        expect(exported).not.toContain(leaked);
      }
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("scrubs display names from the Jev state of a promise gate row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedDm({ id: "dm-gate", text: LIVE_TEXT, createdAt: DAY_NOON });
      yield* db.dmTaskLog.create({
        data: {
          ...TASK_BASE,
          id: "task-gate",
          task: "promise_gate",
          pass: "gate",
          provider: "typesafe",
          promptName: "promise_gate",
          messageIds: ["dm-gate"],
          input: {
            where: "a direct conversation between two people",
            line: { author: "Bruno St John", text: "I'll send it over, Fabia" },
            before: [{ author: "Fabia Becaus", text: "Bruno, can you send the deck?" }],
            open_promises: [
              {
                whose: "author",
                by: "Bruno St John",
                made_to: ["Fabia Becaus"],
                text: "Send the deck to Fabia",
                due: null,
              },
            ],
          },
          output: { flagged: true, via: "jev", commits: 0.9 },
        },
      });

      const [gate] = yield* dmTaskRecords(["task-gate"], yield* context);
      const exported = JSON.stringify(gate);

      expect(gate).toMatchObject({ id: "task-gate", task: "promise_gate", redacted: false });
      expect(gate?.input).toMatchObject({
        line: { author: expect.stringMatching(/^Person \d+$/u) },
        before: [{ author: expect.stringMatching(/^Person \d+$/u) }],
        open_promises: [
          {
            by: expect.stringMatching(/^Person \d+$/u),
            made_to: [expect.stringMatching(/^Person \d+$/u)],
          },
        ],
      });

      for (const leaked of ["Bruno", "Fabia", "Becaus", BRUNO_MEMBER_ID, FABIA_MEMBER_ID]) {
        expect(exported).not.toContain(leaked);
      }
    }).pipe(Effect.provide(testLayer)),
  );
});
