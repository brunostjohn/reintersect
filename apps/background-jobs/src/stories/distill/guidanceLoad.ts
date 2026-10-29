import type { Prisma } from "@reintersect/database";
import type { DistillLine, DistillSteer, DistillStory, GuidanceGate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, Option, String } from "effect";
import { loadMemberNames, UNNAMED_PERSON } from "#stories/write/labels";
import { storyRowGate } from "#stories/write/passes";
import { STORY_DISTILL_MAX_STEERS } from "./contract.ts";

const STEER_SELECT = {
  id: true,
  kind: true,
  memberId: true,
  gateKey: true,
  region: true,
  instruction: true,
  beforeText: true,
  afterText: true,
  createdAt: true,
} satisfies Prisma.StorySteerSelect;

const LINE_SELECT = {
  id: true,
  gateKey: true,
  kind: true,
  text: true,
  authorKind: true,
  steerIds: true,
  assertedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StoryGuidanceSelect;

const OLDEST_FIRST = [{ createdAt: "asc" }, { id: "asc" }] as const;

const present = (text: string | null) =>
  Option.filter(Option.fromNullable(text), (value) => String.isNonEmpty(value.trim()));

export const loadGuidanceGates = Effect.fn("stories.distill.loadGuidance")(function* ({
  organizationId,
  storyId,
}: DistillStory) {
  const db = yield* PrismaService;

  const undistilled = { storyId, organizationId, distilledAt: null };
  const gateRows = yield* db.storySteer.findMany({
    where: undistilled,
    distinct: ["gateKey"],
    orderBy: { gateKey: "asc" },
    select: { gateKey: true },
  });

  if (!Array.isNonEmptyReadonlyArray(gateRows)) return Array.empty<GuidanceGate>();

  const gateKeys = Array.map(gateRows, ({ gateKey }) => gateKey);
  const perGate = yield* Effect.forEach(gateKeys, (gateKey) =>
    db.storySteer.findMany({
      where: { ...undistilled, gateKey },
      orderBy: [...OLDEST_FIRST],
      take: STORY_DISTILL_MAX_STEERS,
      select: STEER_SELECT,
    }),
  );
  const steerRows = Array.flatten(perGate);
  const lineRows = yield* db.storyGuidance.findMany({
    where: { storyId, organizationId, status: "active", gateKey: { in: gateKeys } },
    orderBy: [...OLDEST_FIRST],
    select: LINE_SELECT,
  });
  const names = yield* loadMemberNames({
    organizationId,
    memberIds: Array.filterMap(steerRows, ({ memberId }) => Option.fromNullable(memberId)),
  });

  const nameOf = (memberId: string | null) =>
    Option.getOrElse(
      Option.flatMapNullable(Option.fromNullable(memberId), (id) => names.get(id)),
      () => UNNAMED_PERSON,
    );

  return Array.filterMap(gateKeys, (gateKey) =>
    Option.map(
      storyRowGate(gateKey),
      (gate): GuidanceGate => ({
        gate,
        lines: Array.map(
          Array.filter(lineRows, (row) => row.gateKey === gateKey),
          (row, index): DistillLine => ({
            id: row.id,
            key: `g${index + 1}`,
            kind: row.kind,
            text: row.text,
            byPerson: row.authorKind === "person",
            assertedAt: Option.map(Option.fromNullable(row.assertedAt), DateTime.unsafeFromDate),
            createdAt: DateTime.unsafeFromDate(row.createdAt),
            updatedAt: row.updatedAt,
            steerIds: row.steerIds,
          }),
        ),
        steers: Array.map(
          Array.filter(steerRows, (row) => row.gateKey === gateKey),
          (row, index): DistillSteer => ({
            id: row.id,
            key: `s${index + 1}`,
            kind: row.kind,
            name: nameOf(row.memberId),
            region: present(row.region),
            instruction: present(row.instruction),
            before: present(row.beforeText),
            after: present(row.afterText),
            at: DateTime.unsafeFromDate(row.createdAt),
          }),
        ),
      }),
    ),
  );
});
