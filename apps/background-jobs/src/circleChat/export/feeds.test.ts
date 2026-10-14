import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { cardRecords } from "./cardFeed.ts";
import { cardTaskRecords } from "./cardTaskFeed.ts";
import { loadFeedContext } from "./context.ts";
import { cursorOf } from "./cursor.ts";
import { feedPageRows } from "./feeds.ts";
import { START_CURSOR } from "./layout.ts";
import { DELETED } from "./redact.ts";
import {
  DAY_NOON,
  EXPORT_SECRET,
  emptyFeedContext,
  exportScopeFor,
  pageIds,
  pageRequest,
  seedConversationLogs,
  seedExportFixtures,
  seedRedactions,
  seedStructuringLogs,
} from "./testFixtures.ts";

const testLayer = createAllDbsLayer({ seed: true });

const page = pageIds;

describe("structuring export scope", () => {
  it.effect("exports every chat message in the workspace, imported and connected ones too", () =>
    Effect.gen(function* () {
      const fixtures = yield* seedExportFixtures;
      const exported = yield* page("messages");

      expect(exported).toEqual(
        expect.arrayContaining([
          fixtures.native,
          fixtures.slackCircle,
          fixtures.acmeCircle,
          fixtures.discordCircle,
          fixtures.slackAuthor,
          fixtures.slackReplica,
          fixtures.partnerAuthor,
          fixtures.partnerReplica,
          fixtures.dayBefore,
        ]),
      );
      expect(exported).not.toContain(fixtures.tombstoned);
      expect(exported).not.toContain(fixtures.outsideStream);
      expect(exported).not.toContain(fixtures.otherOrg);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves out Connect content from a workspace that opted out", () =>
    Effect.gen(function* () {
      const fixtures = yield* seedExportFixtures;
      const exported = yield* page("messages", { optOuts: [SANDBOX_ORG_ID] });

      expect(exported).toContain(fixtures.native);
      expect(exported).toContain(fixtures.slackReplica);
      expect(exported).not.toContain(fixtures.partnerAuthor);
      expect(exported).not.toContain(fixtures.partnerReplica);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports nothing for an organisation that opted out, and each one only its own", () =>
    Effect.gen(function* () {
      const fixtures = yield* seedExportFixtures;
      const sandbox = yield* page("messages", { organizationId: SANDBOX_ORG_ID });

      expect(yield* page("messages", { optOuts: [REINTERSECT_ORG_ID] })).toEqual([]);
      expect(sandbox).toContain(fixtures.otherOrg);
      expect(sandbox).not.toContain(fixtures.native);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports placements, inputs and corrections of imported and mirrored messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const fixtures = yield* seedExportFixtures;

      yield* seedStructuringLogs(fixtures);

      const placements = yield* db.messagePlacementLog.findMany({
        where: { id: { in: [...(yield* page("placements"))] } },
        select: { messageId: true },
      });

      expect(Array.map(placements, ({ messageId }) => messageId).sort()).toEqual(
        [fixtures.native, fixtures.slackCircle, fixtures.slackAuthor].sort(),
      );
      expect(yield* page("placement-inputs")).toEqual(["snapshot-native"]);
      expect((yield* page("corrections")).sort()).toEqual(
        ["correction-native", "correction-slack-author"].sort(),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a deleted conversation's cards, card tasks and events, even with no card", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { live, deleted } = yield* seedConversationLogs;
      const fixtureConversations = [live, deleted];
      const ofFixtures = {
        OR: [
          { postId: { in: fixtureConversations } },
          { conversationId: { in: fixtureConversations } },
        ],
      };

      expect(
        yield* db.conversationStatusChange.findMany({
          where: { id: { in: [...(yield* page("cards"))] }, ...ofFixtures },
          select: { postId: true },
        }),
      ).toEqual([{ postId: live }]);
      expect(
        yield* db.cardTaskLog.findMany({
          where: { id: { in: [...(yield* page("card-tasks"))] }, ...ofFixtures },
          select: { postId: true },
        }),
      ).toEqual([{ postId: live }]);
      expect(
        yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            id: { in: [...(yield* page("events"))] },
            rootPostId: { in: fixtureConversations },
          },
          select: { rootPostId: true },
        }),
      ).toEqual([{ rootPostId: live }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("redacts a deleted message inside card tasks and status changes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { live, shared, deletedMessageId } = yield* seedRedactions;
      const context = yield* loadFeedContext({ scope: exportScopeFor(), secret: EXPORT_SECRET });
      const tasks = yield* cardTaskRecords(yield* page("card-tasks"), context);
      const changes = yield* cardRecords(yield* page("cards"), context);
      const sharedTasks = yield* db.cardTaskLog.count({ where: { postId: shared } });

      expect(Array.filter(tasks, ({ conversationId }) => conversationId === shared)).toHaveLength(
        sharedTasks,
      );
      expect(tasks).toContainEqual(
        expect.objectContaining({
          requestKey: `deleted-message-${live}`,
          input: { messages: [{ id: DELETED }] },
        }),
      );
      expect(changes).toContainEqual(
        expect.objectContaining({
          conversationId: live,
          why: DELETED,
          evidenceMessageIds: [DELETED],
        }),
      );
      expect(JSON.stringify([tasks, changes])).not.toContain(deletedMessageId);
      expect(JSON.stringify([tasks, changes])).not.toContain("salary");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports tombstones for an organisation even after it opts out", () =>
    Effect.gen(function* () {
      yield* seedExportFixtures;

      expect((yield* page("deletions", { optOuts: [REINTERSECT_ORG_ID] })).length).toBeGreaterThan(
        0,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "pages in time and key order strictly after the cursor and before the settle time",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { live } = yield* seedConversationLogs;

        yield* db.conversationStatusChange.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            postId: live,
            toPhase: "doing",
            source: "machine",
            evidenceAt: DAY_NOON,
            createdAt: DAY_NOON,
          },
        });

        const rows = yield* feedPageRows("cards", pageRequest());
        const [first] = rows;
        const next = yield* feedPageRows(
          "cards",
          pageRequest({}, first === undefined ? START_CURSOR : cursorOf(first)),
        );
        const settled = yield* feedPageRows("cards", {
          ...pageRequest(),
          settleBefore: DAY_NOON.toISOString(),
        });

        expect(rows.length).toBeGreaterThan(1);
        expect(Array.map(next.slice(0, rows.length - 1), ({ id }) => id)).toEqual(
          Array.map(rows.slice(1), ({ id }) => id),
        );
        expect(Array.every(settled, ({ at }) => at.getTime() < DAY_NOON.getTime())).toBe(true);
      }).pipe(Effect.provide(testLayer)),
  );
});

describe("structuring export card records", () => {
  it.effect("exports who or what changed a status, with its card task and versions", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { live } = yield* seedConversationLogs;
      const change = yield* db.conversationStatusChange.create({
        data: {
          teamId: ALL_HANDS_TEAM_ID,
          postId: live,
          toPhase: "waiting",
          source: "machine",
          cause: "model",
          waitingOnRoom: true,
          cardTaskRequestKey: "card-refresh-1",
          cardTask: "status",
          confidence: 0.9,
          promptVersion: "2026-10-12.2",
          rulesVersion: "2026-10-12.2",
          evidenceAt: DAY_NOON,
          createdAt: DAY_NOON,
        },
        select: { id: true },
      });
      const [record] = yield* cardRecords([change.id], emptyFeedContext);

      expect(record).toMatchObject({
        conversationId: live,
        source: "machine",
        cause: "model",
        actorId: null,
        waitingOn: [],
        waitingOnRoom: true,
        cardTaskRequestKey: "card-refresh-1",
        cardTask: "status",
        confidence: 0.9,
        promptVersion: "2026-10-12.2",
        rulesVersion: "2026-10-12.2",
        cardAtExport: { waitingOnRoom: false },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a status change whose card is gone, with its conversation id and no card", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { live } = yield* seedConversationLogs;
      const change = yield* db.conversationStatusChange.create({
        data: {
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          conversationId: live,
          toPhase: "quiet",
          source: "machine",
          cause: "quiet_sweep",
          evidenceAt: DAY_NOON,
          createdAt: DAY_NOON,
        },
        select: { id: true },
      });
      const [record] = yield* cardRecords([change.id], emptyFeedContext);

      expect(record).toMatchObject({
        conversationId: live,
        toPhase: "quiet",
        cause: "quiet_sweep",
        cardAtExport: null,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
