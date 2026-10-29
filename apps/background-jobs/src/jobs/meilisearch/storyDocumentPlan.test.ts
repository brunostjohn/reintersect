import type { StorySearchRow } from "./storyDocumentPlan";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Effect, HashMap, HashSet, Layer, Option } from "effect";
import { vi } from "vitest";
import { Readers } from "#stories/access/index";
import {
  LIVE_STORY_WHERE,
  loadStoryDocumentPlan,
  planStorySlots,
  storyDocumentId,
  storyIdOfDocument,
} from "./storyDocumentPlan";

const MEILISEARCH_DOCUMENT_ID = /^[A-Za-z0-9_-]{1,511}$/;

const STORY_ID = "cmstory0000000000000000001";

const CIRCLE = circleStoryGate("team-design");

const PAIR = pairStoryGate("member-a", "member-b");

const CHAT = agentChatStoryGate("chat-1");

const SOLO = memberStoryGate("member-a");

const members = (...memberIds: ReadonlyArray<string>) => HashSet.fromIterable(memberIds);

const gateReadersOf = (entries: ReadonlyArray<readonly [StoryGate, HashSet.HashSet<string>]>) =>
  HashMap.fromIterable(entries);

const storyRow = (overrides: Partial<StorySearchRow> = {}): StorySearchRow => ({
  id: STORY_ID,
  organizationId: "org-1",
  audienceKind: "workspace",
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  emoji: null,
  title: "Mobile app",
  phase: "doing",
  whereStands: null,
  lastActivityAt: new Date("2026-10-27T09:00:00.000Z"),
  doc: { gates: [] },
  ...overrides,
});

const prismaReturning = (row: StorySearchRow | null, activeMemberIds: ReadonlyArray<string>) => {
  const findFirst = vi.fn(() => Effect.succeed(row));
  const findMany = vi.fn(() => Effect.succeed(activeMemberIds.map((id) => ({ id }))));

  return {
    findFirst,
    layer: Layer.succeed(PrismaService, {
      story: { findFirst },
      member: { findMany },
    } as never),
  };
};

describe("storyDocumentId", () => {
  it("keys the ungated view as open and each gate as its unpadded base64url", () => {
    expect(storyDocumentId(STORY_ID, Option.none())).toBe(`${STORY_ID}_open`);
    expect(storyDocumentId(STORY_ID, Option.some(CIRCLE))).toBe(
      `${STORY_ID}_${Buffer.from(CIRCLE, "utf8").toString("base64url")}`,
    );
  });

  it("writes only characters Meilisearch accepts in a document id", () => {
    const gates = [CIRCLE, PAIR, CHAT, SOLO, circleStoryGate("team_with-under_scores")];

    for (const gate of gates) {
      expect(storyDocumentId(STORY_ID, Option.some(gate))).toMatch(MEILISEARCH_DOCUMENT_ID);
    }
    expect(storyDocumentId(STORY_ID, Option.none())).toMatch(MEILISEARCH_DOCUMENT_ID);
  });

  it("reads the story back from any of its document ids", () => {
    expect(storyIdOfDocument(`${STORY_ID}_open`)).toBe(STORY_ID);
    expect(storyIdOfDocument(storyDocumentId(STORY_ID, Option.some(PAIR)))).toBe(STORY_ID);
  });
});

describe("planStorySlots", () => {
  it("opens a workspace story's ungated view to the whole workspace", () => {
    expect(
      planStorySlots({
        storyId: STORY_ID,
        audienceReaders: Readers.AllActiveMembers(),
        gates: [],
        gateReaders: HashMap.empty(),
      }),
    ).toStrictEqual([
      {
        id: `${STORY_ID}_open`,
        gate: Option.none(),
        workspace: true,
        readerMemberIds: [],
      },
    ]);
  });

  it("gives a workspace story's gate views their own readers and skips a gate nobody reads", () => {
    const slots = planStorySlots({
      storyId: STORY_ID,
      audienceReaders: Readers.AllActiveMembers(),
      gates: [CIRCLE, SOLO],
      gateReaders: gateReadersOf([
        [CIRCLE, members("member-c", "member-a")],
        [SOLO, members()],
      ]),
    });

    expect(slots).toStrictEqual([
      {
        id: `${STORY_ID}_open`,
        gate: Option.none(),
        workspace: true,
        readerMemberIds: [],
      },
      {
        id: storyDocumentId(STORY_ID, Option.some(CIRCLE)),
        gate: Option.some(CIRCLE),
        workspace: false,
        readerMemberIds: ["member-a", "member-c"],
      },
    ]);
  });

  it("limits a gated story's views to the members who also pass its audience", () => {
    const slots = planStorySlots({
      storyId: STORY_ID,
      audienceReaders: Readers.Members({ memberIds: members("member-b", "member-a") }),
      gates: [CHAT, PAIR],
      gateReaders: gateReadersOf([
        [CHAT, members("member-a", "member-z")],
        [PAIR, members("member-y")],
      ]),
    });

    expect(slots).toStrictEqual([
      {
        id: `${STORY_ID}_open`,
        gate: Option.none(),
        workspace: false,
        readerMemberIds: ["member-a", "member-b"],
      },
      {
        id: storyDocumentId(STORY_ID, Option.some(CHAT)),
        gate: Option.some(CHAT),
        workspace: false,
        readerMemberIds: ["member-a"],
      },
    ]);
  });

  it("writes nothing for a gated story nobody can read", () => {
    expect(
      planStorySlots({
        storyId: STORY_ID,
        audienceReaders: Readers.Members({ memberIds: members() }),
        gates: [CIRCLE],
        gateReaders: gateReadersOf([[CIRCLE, members("member-a")]]),
      }),
    ).toStrictEqual([]);
  });

  it("skips a gate whose readers weren't loaded", () => {
    expect(
      planStorySlots({
        storyId: STORY_ID,
        audienceReaders: Readers.AllActiveMembers(),
        gates: [CIRCLE],
        gateReaders: HashMap.empty(),
      }),
    ).toHaveLength(1);
  });
});

describe("loadStoryDocumentPlan", () => {
  it.effect("plans nothing for a story that is gone, dismissed, merged or archived", () => {
    const prisma = prismaReturning(null, []);

    return Effect.gen(function* () {
      const plan = yield* loadStoryDocumentPlan(STORY_ID);

      expect(plan).toStrictEqual(Option.none());
      expect(prisma.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: STORY_ID, ...LIVE_STORY_WHERE } }),
      );
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("plans a gate view from the story's gate rows and their active readers", () => {
    const row = storyRow({ doc: { gates: [{ gate: SOLO }, { gate: "not a gate" }] } });
    const prisma = prismaReturning(row, ["member-a"]);

    return Effect.gen(function* () {
      const plan = yield* loadStoryDocumentPlan(STORY_ID);

      expect(Option.map(plan, ({ slots }) => slots)).toStrictEqual(
        Option.some([
          {
            id: `${STORY_ID}_open`,
            gate: Option.none(),
            workspace: true,
            readerMemberIds: [],
          },
          {
            id: storyDocumentId(STORY_ID, Option.some(SOLO)),
            gate: Option.some(SOLO),
            workspace: false,
            readerMemberIds: ["member-a"],
          },
        ]),
      );
    }).pipe(Effect.provide(prisma.layer));
  });

  it.effect("plans no view for a member story whose member is no longer active", () => {
    const row = storyRow({ audienceKind: "member", audienceMemberId: "member-gone" });
    const prisma = prismaReturning(row, []);

    return Effect.gen(function* () {
      const plan = yield* loadStoryDocumentPlan(STORY_ID);

      expect(Option.map(plan, ({ slots }) => slots)).toStrictEqual(Option.some([]));
    }).pipe(Effect.provide(prisma.layer));
  });
});
