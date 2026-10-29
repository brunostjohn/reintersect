import type { StoryBriefSentence } from "@reintersect/effect/schema";
import type { StoryBriefDraft } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { type Prisma, PrismaService } from "@reintersect/database";
import { StoryBriefSentencesSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Schema } from "effect";

export interface StoryBriefWindowOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
}

export const loadBriefedMembers = Effect.fn("stories.brief.loadBriefed")(function* ({
  organizationId,
  windowEndedAt,
}: StoryBriefWindowOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberStoryBrief.findMany({
    where: { organizationId, windowEndedAt: new Date(windowEndedAt), status: "ready" },
    select: { memberId: true },
  });

  return HashSet.fromIterable(Array.map(rows, ({ memberId }) => memberId));
});

export const loadMembersWithBrief = Effect.fn("stories.brief.loadMembersWithBrief")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberStoryBrief.findMany({
    where: { organizationId, status: "ready" },
    distinct: ["memberId"],
    select: { memberId: true },
  });

  return HashSet.fromIterable(Array.map(rows, ({ memberId }) => memberId));
});

export interface FreshBriefOptions {
  readonly organizationId: string;
  readonly signatureKey: string;
  readonly fresh: Prisma.MemberStoryBriefWhereInput;
}

export const loadFreshBrief = Effect.fn("stories.brief.loadFresh")(function* ({
  organizationId,
  signatureKey,
  fresh,
}: FreshBriefOptions) {
  const db = yield* PrismaService;

  const row = yield* db.memberStoryBrief.findFirst({
    where: { ...fresh, organizationId, signatureKey, status: "ready" },
    orderBy: [{ windowEndedAt: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, sentences: true, model: true, promptVersion: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ id, sentences, model, promptVersion }) =>
    Option.map(
      Schema.decodeUnknownOption(StoryBriefSentencesSchema)(sentences),
      (decoded): StoryBriefDraft => ({
        sentences: decoded,
        model,
        promptVersion,
        costUsd: null,
        latencyMs: null,
        copiedFromBriefId: Option.some(id),
      }),
    ),
  );
});

export interface StoryBriefMemberRow {
  readonly memberId: string;
  readonly sentences: ReadonlyArray<StoryBriefSentence>;
}

export interface SaveGroupBriefsOptions extends StoryBriefWindowOptions {
  readonly signatureKey: string;
  readonly draft: StoryBriefDraft;
  readonly members: Array.NonEmptyReadonlyArray<StoryBriefMemberRow>;
  readonly generatedAt: number;
}

export const saveGroupBriefs = Effect.fn("stories.brief.save")(function* ({
  organizationId,
  windowEndedAt,
  signatureKey,
  draft,
  members,
  generatedAt,
}: SaveGroupBriefsOptions) {
  const db = yield* PrismaService;

  const leadId = createId();
  const copiedFrom = Option.getOrElse(draft.copiedFromBriefId, () => leadId);
  const rows = Array.map(members, ({ memberId, sentences }, index) => {
    const lead = index === 0 && Option.isNone(draft.copiedFromBriefId);

    return {
      id: index === 0 ? leadId : createId(),
      organizationId,
      memberId,
      signatureKey,
      windowEndedAt: new Date(windowEndedAt),
      status: "ready" as const,
      sentences: [...sentences],
      model: draft.model,
      promptVersion: draft.promptVersion,
      costUsd: lead ? draft.costUsd : null,
      latencyMs: lead ? draft.latencyMs : null,
      copiedFromBriefId: lead ? null : copiedFrom,
      generatedAt: new Date(generatedAt),
    };
  });
  const memberIds = Array.map(members, ({ memberId }) => memberId);

  const created = yield* db.memberStoryBrief.createMany({ data: rows, skipDuplicates: true });

  yield* db.memberStoryBrief.deleteMany({
    where: {
      organizationId,
      memberId: { in: memberIds },
      windowEndedAt: { lt: new Date(windowEndedAt) },
    },
  });

  return created.count;
});
