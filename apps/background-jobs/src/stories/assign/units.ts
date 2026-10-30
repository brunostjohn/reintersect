import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { CascadeTrigger, CascadeUnit, RoomUnitsOptions } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Match, Option, Order, Record } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { loadImportedConversations } from "#stories/provenance";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { centroidOf, roomGateOf, storyStanding, whenAny } from "./rows.ts";

const ADVANCED_PHASES = HashSet.fromIterable<ConversationPhase>(["doing", "done", "waiting"]);

const UNIT_SELECT = {
  kind: true,
  sourceKey: true,
  sourceId: true,
  eligible: true,
  embedding: true,
  embeddingModel: true,
  startedAt: true,
  lastActivityAt: true,
} satisfies Prisma.StoryUnitSelect;

const MEMBERSHIP_SELECT = {
  storyId: true,
  sourceKey: true,
  updatedAt: true,
  story: {
    select: {
      dismissedAt: true,
      mergedIntoStoryId: true,
      archivedAt: true,
      themeProfile: { select: { centroid: true } },
    },
  },
} satisfies Prisma.StorySourceSelect;

const CARD_TRIGGER_SELECT = {
  id: true,
  phase: true,
  phaseSource: true,
  phaseChangedAt: true,
  post: { select: { currentDecision: { select: { createdAt: true } } } },
} satisfies Prisma.ConversationCardSelect;

type MembershipRow = Prisma.StorySourceGetPayload<{ select: typeof MEMBERSHIP_SELECT }>;

type CardTriggerRow = Prisma.ConversationCardGetPayload<{ select: typeof CARD_TRIGGER_SELECT }>;

const byNewest = Order.reverse(Order.Date);

const firedWhen = (trigger: CascadeTrigger, fired: boolean) =>
  Option.liftPredicate(trigger, () => fired);

const conversationTriggers = (card: CardTriggerRow, isNew: (at: Date) => boolean) =>
  Array.getSomes([
    firedWhen(
      "decision",
      Option.exists(Option.fromNullable(card.post.currentDecision), ({ createdAt }) =>
        isNew(createdAt),
      ),
    ),
    firedWhen("phase", HashSet.has(ADVANCED_PHASES, card.phase) && isNew(card.phaseChangedAt)),
    firedWhen("correction", card.phaseSource === "person" && isNew(card.phaseChangedAt)),
  ]);

export const loadCascadeUnits = Effect.fn("stories.assign.units")(function* ({
  organizationId,
  roomKey,
  unitKeys,
}: RoomUnitsOptions) {
  const db = yield* PrismaService;
  const model = yield* storyEmbeddingModel;

  const gate = yield* roomGateOf(roomKey);
  const rows = yield* whenAny(
    unitKeys,
    db.storyUnit.findMany({
      where: { organizationId, roomKey, sourceKey: { in: Array.dedupe(unitKeys) } },
      orderBy: { sourceKey: "asc" },
      select: UNIT_SELECT,
    }),
  );
  const keys = Array.map(rows, ({ sourceKey }) => sourceKey);
  const idsOf = (kind: CascadeUnit["kind"]) =>
    Array.filterMap(rows, (row) => Option.liftPredicate(row.sourceId, () => row.kind === kind));
  const postIds = idsOf("conversation");
  const callIds = idsOf("call");

  const memberships = yield* whenAny(
    keys,
    db.storySource.findMany({
      where: { organizationId, state: "active", sourceKey: { in: keys } },
      select: MEMBERSHIP_SELECT,
    }),
  );
  const cards = yield* whenAny(
    postIds,
    db.conversationCard.findMany({
      where: { id: { in: postIds }, team: { orgId: organizationId } },
      select: CARD_TRIGGER_SELECT,
    }),
  );
  const imported = yield* loadImportedConversations(postIds);
  const calls = yield* whenAny(
    callIds,
    db.call.findMany({
      where: { id: { in: callIds }, organizationId },
      select: { id: true, summaryAt: true },
    }),
  );

  const membershipsByUnit = Array.groupBy(memberships, ({ sourceKey }) => sourceKey);
  const cardsById = HashMap.fromIterable(Array.map(cards, (card) => [card.id, card] as const));
  const summariesById = HashMap.fromIterable(
    Array.map(calls, ({ id, summaryAt }) => [id, Option.fromNullable(summaryAt)] as const),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.assign.room": roomKey,
    "stories.assign.units": rows.length,
  });

  return Array.map(rows, (row) => {
    const held = Option.getOrElse(Record.get(membershipsByUnit, row.sourceKey), () =>
      Array.empty<MembershipRow>(),
    );
    const since = Array.head(
      Array.sort(
        Array.map(held, ({ updatedAt }) => updatedAt),
        byNewest,
      ),
    );
    const isNew = (at: Date) =>
      Option.match(since, {
        onNone: () => true,
        onSome: (boundary) => at.getTime() > boundary.getTime(),
      });

    return {
      unitKey: row.sourceKey,
      kind: row.kind,
      sourceId: row.sourceId,
      gate,
      eligible: row.eligible,
      embedding: Option.liftPredicate(
        row.embedding,
        (vector) => row.embeddingModel === model && vector.length === STORY_EMBEDDING_DIMENSIONS,
      ),
      startedAt: row.startedAt,
      lastActivityAt: row.lastActivityAt,
      memberships: Array.map(held, ({ storyId, story }) => ({
        storyId,
        standing: storyStanding(story),
        centroid: centroidOf(story.themeProfile),
      })),
      triggers: Match.value(row.kind).pipe(
        Match.when("conversation", () =>
          Option.match(HashMap.get(cardsById, row.sourceId), {
            onNone: () => [],
            onSome: (card) =>
              HashSet.has(imported, card.id) ? [] : conversationTriggers(card, isNew),
          }),
        ),
        Match.when("call", () =>
          Option.toArray(
            firedWhen(
              "callSummary",
              Option.exists(Option.flatten(HashMap.get(summariesById, row.sourceId)), isNew),
            ),
          ),
        ),
        Match.orElse(() => []),
      ),
    } satisfies CascadeUnit;
  });
});
