import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { customEmojiModelMeaning } from "#emoji/customEmojiLegend";

export type UsableCustomEmojiSource =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly id: string; readonly name: string };

export interface UsableCustomEmoji {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
  readonly meaning: string | null;
  readonly source: UsableCustomEmojiSource;
  readonly animated: boolean;
}

export interface UsableCircleIdsOptions {
  readonly ownerCircleIds: ReadonlyArray<string>;
  readonly participantCircleIds: ReadonlyArray<ReadonlyArray<string>>;
  readonly sharedCircleIds?: ReadonlyArray<string>;
}

export const usableCircleIds = ({
  ownerCircleIds,
  participantCircleIds,
  sharedCircleIds = [],
}: UsableCircleIdsOptions) =>
  pipe(
    Array.isNonEmptyReadonlyArray(sharedCircleIds)
      ? [...participantCircleIds, sharedCircleIds]
      : participantCircleIds,
    Array.reduce(Array.dedupe(ownerCircleIds), (kept, circleIds) =>
      Array.intersection(kept, circleIds),
    ),
  );

const ACTIVE_CIRCLE_MEMBERSHIPS = {
  where: { disabled: false },
  select: { teamId: true },
} as const;

interface LoadUsableCircleIdsOptions {
  readonly conversationId: string;
  readonly orgId: string;
}

export const loadUsableCircleIds = Effect.fn("customEmoji.loadUsableCircleIds")(function* ({
  conversationId,
  orgId,
}: LoadUsableCircleIdsOptions) {
  const db = yield* PrismaService;

  const found = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, organizationId: orgId },
      select: {
        memberId: true,
        participants: { select: { memberId: true } },
        sharedWithMembers: { select: { memberId: true } },
        sharedWithCircles: { select: { teamId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Array.empty<string>();

  const conversation = found.value;
  const participantIds = pipe(
    [...conversation.participants, ...conversation.sharedWithMembers],
    Array.map(({ memberId }) => memberId),
    Array.dedupe,
    Array.filter((memberId) => memberId !== conversation.memberId),
  );
  const members = yield* db.member.findMany({
    where: {
      id: { in: [conversation.memberId, ...participantIds] },
      organizationId: orgId,
      deactivated: false,
    },
    select: { id: true, teamMember: ACTIVE_CIRCLE_MEMBERSHIPS },
  });
  const circleIdsOf = (memberId: string) =>
    pipe(
      Array.findFirst(members, ({ id }) => id === memberId),
      Option.map(({ teamMember }) => Array.map(teamMember, ({ teamId }) => teamId)),
      Option.getOrElse(() => Array.empty<string>()),
    );

  return usableCircleIds({
    ownerCircleIds: circleIdsOf(conversation.memberId),
    participantCircleIds: pipe(
      participantIds,
      Array.filter((memberId) => Array.some(members, ({ id }) => id === memberId)),
      Array.map(circleIdsOf),
    ),
    sharedCircleIds: Array.map(conversation.sharedWithCircles, ({ teamId }) => teamId),
  });
});

interface ResolveUsableCustomEmojiOptions {
  readonly orgId: string;
  readonly circleIds: ReadonlyArray<string>;
  readonly query?: string;
  readonly names?: ReadonlyArray<string>;
  readonly limit: number;
}

export const resolveUsableCustomEmoji = Effect.fn("customEmoji.resolveUsable")(function* ({
  orgId,
  circleIds,
  query,
  names,
  limit,
}: ResolveUsableCustomEmojiOptions) {
  const db = yield* PrismaService;

  const needle = query?.trim().replace(/^:+|:+$/g, "") ?? "";
  const matching: ReadonlyArray<Prisma.CustomEmojiWhereInput> =
    needle.length === 0
      ? []
      : [
          {
            OR: [
              { name: { contains: needle, mode: "insensitive" } },
              { aliases: { some: { name: { contains: needle, mode: "insensitive" } } } },
              { meaning: { contains: needle, mode: "insensitive" } },
              { caption: { contains: needle, mode: "insensitive" } },
            ],
          },
        ];
  const naming: ReadonlyArray<Prisma.CustomEmojiWhereInput> =
    names === undefined
      ? []
      : [
          {
            OR: [{ name: { in: [...names] } }, { aliases: { some: { name: { in: [...names] } } } }],
          },
        ];
  const rows = yield* db.customEmoji.findMany({
    where: {
      organizationId: orgId,
      deletedAt: null,
      AND: [{ OR: [{ teamId: null }, { teamId: { in: [...circleIds] } }] }, ...matching, ...naming],
    },
    select: {
      id: true,
      name: true,
      aliases: { select: { name: true } },
      meaning: true,
      caption: true,
      imageAnimated: true,
      team: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
    take: limit + 1,
  });

  return {
    emoji: pipe(
      Array.take(rows, limit),
      Array.map(
        (row): UsableCustomEmoji => ({
          id: row.id,
          name: row.name,
          aliases: Array.map(row.aliases, (alias) => alias.name),
          meaning: customEmojiModelMeaning(row),
          source: Option.match(Option.fromNullable(row.team), {
            onNone: (): UsableCustomEmojiSource => ({ kind: "workspace" }),
            onSome: ({ id, name }): UsableCustomEmojiSource => ({ kind: "circle", id, name }),
          }),
          animated: row.imageAnimated ?? false,
        }),
      ),
    ),
    truncated: rows.length > limit,
  };
});
