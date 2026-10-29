import type {
  StoryDeletedSentence,
  StoryGuidanceLine,
  StoryRecentEdit,
} from "#stories/write/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { STORY_UNGATED_KEY, type StoryGate } from "@reintersect/effect/schema";
import { STORY_GUIDANCE_MAX_CHARS, STORY_GUIDANCE_MAX_LINES } from "@reintersect/zero/mutations";
import { Array, DateTime, Effect, Option, Order, pipe, String } from "effect";
import { whenAny } from "#stories/assign/rows";
import { loadMemberNames, UNNAMED_PERSON } from "#stories/write/labels";
import { StoryGuidanceOrigin } from "#stories/write/types";
import { SENTENCE_BREAK } from "#voice/check";

export const STORY_RECENT_EDITS_MAX = 10;

export const STORY_RECENT_DELETIONS_MAX = 20;

export const STORY_DELETION_WINDOW_DAYS = 30;

const STEER_SELECT = {
  id: true,
  kind: true,
  memberId: true,
  blockId: true,
  instruction: true,
  beforeText: true,
  afterText: true,
  createdAt: true,
} satisfies Prisma.StorySteerSelect;

const NEWEST_FIRST = [{ createdAt: "desc" }, { id: "desc" }] as const;

const byNewest = Order.reverse(
  Order.mapInput(Order.Date, ({ createdAt }: { readonly createdAt: Date }) => createdAt),
);

const nonEmpty = (text: string | null) =>
  Option.filter(Option.fromNullable(text), (value) => String.isNonEmpty(value.trim()));

export interface LoadStorySteeringOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly now: DateTime.Utc;
}

export const loadStorySteering = Effect.fn("stories.write.loadSteering")(function* ({
  organizationId,
  storyId,
  gates,
  now,
}: LoadStorySteeringOptions) {
  const db = yield* PrismaService;

  const scope = {
    storyId,
    organizationId,
    gateKey: { in: Array.dedupe([STORY_UNGATED_KEY, ...gates]) },
  };
  const guidanceRows = yield* db.storyGuidance.findMany({
    where: { ...scope, status: "active" },
    orderBy: [...NEWEST_FIRST],
    select: {
      gateKey: true,
      kind: true,
      text: true,
      authorKind: true,
      authorMemberId: true,
      steerIds: true,
      assertedAt: true,
      createdAt: true,
      editedAt: true,
    },
  });
  const editRows = yield* db.storySteer.findMany({
    where: { ...scope, distilledAt: null },
    orderBy: [...NEWEST_FIRST],
    take: STORY_RECENT_EDITS_MAX,
    select: STEER_SELECT,
  });
  const deletionRows = yield* db.storySteer.findMany({
    where: {
      ...scope,
      kind: "edit",
      afterText: null,
      beforeText: { not: null },
      createdAt: {
        gte: DateTime.toDate(DateTime.subtract(now, { days: STORY_DELETION_WINDOW_DAYS })),
      },
    },
    orderBy: [...NEWEST_FIRST],
    select: STEER_SELECT,
  });

  const kept = Array.flatMap(scope.gateKey.in, (gateKey) => {
    const [, placed] = Array.mapAccum(
      Array.take(
        Array.filter(guidanceRows, (row) => row.gateKey === gateKey),
        STORY_GUIDANCE_MAX_LINES,
      ),
      0,
      (chars, row) => [chars + row.text.length, { row, chars: chars + row.text.length }] as const,
    );

    return Array.map(
      Array.takeWhile(placed, ({ chars }) => chars <= STORY_GUIDANCE_MAX_CHARS),
      ({ row }) => row,
    );
  });
  const edits = pipe(
    [...editRows, ...Array.take(deletionRows, STORY_RECENT_DELETIONS_MAX)],
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.sort(byNewest),
  );
  const keptSteerIds = Array.dedupe(Array.flatMap(kept, (row) => row.steerIds));
  const guidanceSteers = yield* whenAny(
    keptSteerIds,
    db.storySteer.findMany({
      where: { id: { in: keptSteerIds }, storyId, organizationId },
      select: { id: true, kind: true, memberId: true, createdAt: true },
    }),
  );
  const names = yield* loadMemberNames({
    organizationId,
    memberIds: Array.getSomes(
      Array.map(
        [
          ...Array.map(kept, ({ authorMemberId }) => authorMemberId),
          ...Array.map(guidanceSteers, ({ memberId }) => memberId),
          ...Array.map(edits, ({ memberId }) => memberId),
        ],
        Option.fromNullable,
      ),
    ),
  });

  const nameOf = (memberId: string | null) =>
    Option.getOrElse(
      Option.flatMap(Option.fromNullable(memberId), (id) => Option.fromNullable(names.get(id))),
      () => UNNAMED_PERSON,
    );
  const originOf = (row: (typeof kept)[number]) =>
    row.authorKind === "person"
      ? StoryGuidanceOrigin.Person({
          name: nameOf(row.authorMemberId),
          at: DateTime.unsafeFromDate(row.editedAt ?? row.createdAt),
        })
      : Option.match(
          Array.head(
            Array.sort(
              Array.filter(guidanceSteers, ({ id }) => Array.contains(row.steerIds, id)),
              byNewest,
            ),
          ),
          {
            onNone: () =>
              StoryGuidanceOrigin.Distilled({ at: DateTime.unsafeFromDate(row.createdAt) }),
            onSome: (steer) =>
              StoryGuidanceOrigin.Steer({
                name: nameOf(steer.memberId),
                kind: steer.kind,
                at: DateTime.unsafeFromDate(steer.createdAt),
              }),
          },
        );

  return {
    guidance: Array.map(
      kept,
      (row): StoryGuidanceLine => ({
        kind: row.kind,
        text: row.text,
        assertedAt: Option.map(Option.fromNullable(row.assertedAt), DateTime.unsafeFromDate),
        origin: originOf(row),
      }),
    ),
    edits: Array.map(
      edits,
      (row): StoryRecentEdit => ({
        kind: row.kind,
        name: nameOf(row.memberId),
        blockId: Option.fromNullable(row.blockId),
        instruction: nonEmpty(row.instruction),
        before: nonEmpty(row.beforeText),
        after: nonEmpty(row.afterText),
        at: DateTime.unsafeFromDate(row.createdAt),
      }),
    ),
    deletedSentences: Array.flatMap(deletionRows, ({ beforeText, createdAt }) =>
      pipe(
        (beforeText ?? "").split(SENTENCE_BREAK),
        Array.map((text) => text.trim()),
        Array.filter(String.isNonEmpty),
        Array.map(
          (text): StoryDeletedSentence => ({ text, at: DateTime.unsafeFromDate(createdAt) }),
        ),
      ),
    ),
  };
});
