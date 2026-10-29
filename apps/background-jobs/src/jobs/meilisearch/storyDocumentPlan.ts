import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  Array,
  Effect,
  Encoding,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
  Schema,
  String,
} from "effect";
import { audienceOf, Readers, readersOfAudience } from "#stories/access/index";
import { readersOfGates } from "#stories/access/readers";

const OPEN_DOCUMENT_SUFFIX = "open";

export const LIVE_STORY_WHERE = {
  dismissedAt: null,
  mergedIntoStoryId: null,
  archivedAt: null,
  composeState: null,
} satisfies Prisma.StoryWhereInput;

export const STORY_SEARCH_SELECT = {
  id: true,
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  emoji: true,
  title: true,
  phase: true,
  whereStands: true,
  lastActivityAt: true,
  doc: { select: { gates: { select: { gate: true } } } },
} satisfies Prisma.StorySelect;

export type StorySearchRow = Prisma.StoryGetPayload<{ select: typeof STORY_SEARCH_SELECT }>;

export interface StoryDocumentSlot {
  readonly id: string;
  readonly gate: Option.Option<StoryGate>;
  readonly workspace: boolean;
  readonly readerMemberIds: ReadonlyArray<string>;
}

export interface StoryDocumentPlan {
  readonly story: StorySearchRow;
  readonly slots: ReadonlyArray<StoryDocumentSlot>;
}

export const storyDocumentId = (storyId: string, gate: Option.Option<StoryGate>) =>
  `${storyId}_${Option.match(gate, {
    onNone: () => OPEN_DOCUMENT_SUFFIX,
    onSome: Encoding.encodeBase64Url,
  })}`;

export const storyIdOfDocument = (documentId: string) =>
  Array.headNonEmpty(String.split(documentId, "_"));

interface ReaderSlotOptions {
  readonly storyId: string;
  readonly gate: Option.Option<StoryGate>;
  readonly readers: HashSet.HashSet<string>;
}

const readerSlot = ({ storyId, gate, readers }: ReaderSlotOptions) =>
  Option.liftPredicate(
    {
      id: storyDocumentId(storyId, gate),
      gate,
      workspace: false,
      readerMemberIds: Array.sort(HashSet.toValues(readers), Order.string),
    } satisfies StoryDocumentSlot,
    ({ readerMemberIds }) => Array.isNonEmptyReadonlyArray(readerMemberIds),
  );

const withinAudience = (audienceReaders: Readers, readers: HashSet.HashSet<string>) =>
  Readers.$match(audienceReaders, {
    AllActiveMembers: () => readers,
    Members: ({ memberIds }) => HashSet.intersection(readers, memberIds),
  });

export interface PlanStorySlotsOptions {
  readonly storyId: string;
  readonly audienceReaders: Readers;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly gateReaders: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>;
}

export const planStorySlots = ({
  storyId,
  audienceReaders,
  gates,
  gateReaders,
}: PlanStorySlotsOptions) => {
  const open = Readers.$match(audienceReaders, {
    AllActiveMembers: () =>
      Option.some({
        id: storyDocumentId(storyId, Option.none()),
        gate: Option.none<StoryGate>(),
        workspace: true,
        readerMemberIds: Array.empty<string>(),
      } satisfies StoryDocumentSlot),
    Members: ({ memberIds }) => readerSlot({ storyId, gate: Option.none(), readers: memberIds }),
  });
  const gated = Array.filterMap(gates, (gate) =>
    readerSlot({
      storyId,
      gate: Option.some(gate),
      readers: withinAudience(
        audienceReaders,
        Option.getOrElse(HashMap.get(gateReaders, gate), () => HashSet.empty<string>()),
      ),
    }),
  );

  return Array.appendAll(Option.toArray(open), gated);
};

const storyGatesOf = (story: StorySearchRow) =>
  pipe(
    story.doc?.gates ?? [],
    Array.filterMap(({ gate }) => Schema.decodeUnknownOption(StoryGateSchema)(gate)),
    Array.dedupe,
    Array.sort(Order.string),
  );

export const planStoryDocuments = Effect.fn("meilisearch.planStoryDocuments")(function* (
  story: StorySearchRow,
) {
  const { id: storyId, organizationId } = story;
  const gates = storyGatesOf(story);
  const audience = audienceOf(story);

  if (Option.isNone(audience)) return { story, slots: Array.empty<StoryDocumentSlot>() };

  const audienceReaders = yield* readersOfAudience({ organizationId, audience: audience.value });
  const gateReaders = yield* readersOfGates({ organizationId, gates });

  return { story, slots: planStorySlots({ storyId, audienceReaders, gates, gateReaders }) };
});

export const loadStoryDocumentPlan = Effect.fn("meilisearch.loadStoryDocumentPlan")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;

  const story = yield* db.story.findFirst({
    where: { id: storyId, ...LIVE_STORY_WHERE },
    select: STORY_SEARCH_SELECT,
  });

  return yield* Effect.transposeMapOption(Option.fromNullable(story), planStoryDocuments);
});
