import type { ConvertPerson } from "@reintersect/chat-import";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { mentionAttrsOption } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe } from "effect";

const documentNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], documentNodes),
];

const personMentionIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(
    Array.filterMap(Array.flatMap(documents, documentNodes), (node) =>
      pipe(
        Option.liftPredicate(node, ({ type }) => type === "mention"),
        Option.flatMap(({ attrs }) => mentionAttrsOption(attrs)),
        Option.filter(({ itemType }) => itemType === "person"),
        Option.map(({ id }): string => id),
      ),
    ),
  );

export interface ChatUserIdsOptions {
  readonly chatPeerId: string;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadChatUserIds = Effect.fn("connect.chat.mentionedUserIds")(function* ({
  chatPeerId,
  documents,
}: ChatUserIdsOptions) {
  const db = yield* PrismaService;

  const ids = personMentionIds(documents);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, string>();

  const actors = yield* db.actor.findMany({
    where: {
      id: { in: [...ids] },
      kind: "external",
      sourcePeerId: chatPeerId,
      externalUserId: { not: null },
    },
    select: { id: true, externalUserId: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(actors, ({ id, externalUserId }) =>
      Option.map(Option.fromNullable(externalUserId), (userId) => [id, userId] as const),
    ),
  );
});

interface RosterMention {
  readonly id: string;
  readonly externalUserId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly peer: { readonly displayName: string };
}

const ensureRosterActor = Effect.fn("connect.chat.ensureRosterActor")(function* (
  chatPeerId: string,
  member: RosterMention,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const actor = yield* db.actor.upsert({
        where: {
          sourcePeerId_externalUserId: {
            sourcePeerId: chatPeerId,
            externalUserId: member.externalUserId,
          },
        },
        create: {
          kind: "external",
          sourcePeerId: chatPeerId,
          externalUserId: member.externalUserId,
          displayName: member.displayName,
          avatarUrl: member.avatarUrl,
          externalWorkspaceName: member.peer.displayName,
        },
        update: {},
        select: { id: true },
      });

      yield* db.connectChannelMember.update({
        where: { id: member.id },
        data: { actorId: actor.id },
        select: { id: true },
      });

      return actor.id;
    }),
  );
});

export interface MentionedChatPeopleOptions {
  readonly chatPeerId: string;
  readonly externalUserIds: ReadonlyArray<string>;
}

export const mentionedChatPeople = Effect.fn("connect.chat.mentionedPeople")(function* ({
  chatPeerId,
  externalUserIds,
}: MentionedChatPeopleOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(externalUserIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return new Map<string, ConvertPerson>();

  const actors = yield* db.actor.findMany({
    where: { sourcePeerId: chatPeerId, externalUserId: { in: [...ids] } },
    select: { id: true, externalUserId: true, displayName: true },
  });
  const known = Array.filterMap(actors, ({ id, externalUserId, displayName }) =>
    Option.map(
      Option.all([Option.fromNullable(externalUserId), Option.fromNullable(displayName)]),
      ([userId, name]) => [userId, { memberId: id, displayName: name }] as const,
    ),
  );
  const missing = Array.difference(
    ids,
    Array.map(known, ([userId]) => userId),
  );
  const roster = yield* Effect.if(Array.isNonEmptyReadonlyArray(missing), {
    onTrue: () =>
      db.connectChannelMember.findMany({
        where: {
          peerId: chatPeerId,
          externalUserId: { in: [...missing] },
          forgottenAt: null,
        },
        select: {
          id: true,
          externalUserId: true,
          displayName: true,
          avatarUrl: true,
          state: true,
          isBot: true,
          peer: { select: { displayName: true } },
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const [named, mentionable] = Array.partition(
    roster,
    ({ state, isBot }) => state === "present" && !isBot,
  );
  const linked = yield* Effect.forEach(mentionable, (member) =>
    Effect.map(
      ensureRosterActor(chatPeerId, member),
      (actorId) =>
        [
          member.externalUserId,
          { memberId: actorId, displayName: member.displayName } satisfies ConvertPerson,
        ] as const,
    ),
  );

  return new Map<string, ConvertPerson>([
    ...known,
    ...linked,
    ...Array.map(
      named,
      ({ externalUserId, displayName }) =>
        [externalUserId, { displayName } satisfies ConvertPerson] as const,
    ),
  ]);
});
