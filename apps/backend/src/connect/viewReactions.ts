import type { ActorKind, Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewReaction, ConnectViewResources } from "@reintersect/effect/schema";
import { ACTOR_IDENTITY_SELECT } from "@reintersect/database";
import { externalDisplayName } from "@reintersect/effect/calls";
import {
  CONNECT_VIEW_REACTION_NAME_LIMIT,
  CUSTOM_REACTION_KEY_PREFIX,
} from "@reintersect/effect/schema";
import { actorIdentity, hasActorIdentitySource, userDisplayName } from "@reintersect/effect/utils";
import { decodeTextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option, Order, pipe, Record, String } from "effect";
import { createdUntil } from "./viewVisibility";

const VIEW_REACTION_SELECT = {
  emoji: true,
  anchor: true,
  actor: { select: ACTOR_IDENTITY_SELECT },
  createdByTeamMember: {
    select: {
      member: {
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      },
    },
  },
} satisfies Prisma.TeamMessageBoardPostReactionSelect;

export const VIEW_REACTIONS_ARGS = {
  select: VIEW_REACTION_SELECT,
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
} satisfies Prisma.TeamMessageBoardPost$reactionsArgs;

export const viewReactionsArgs = (until: Option.Option<Date>) =>
  ({
    ...VIEW_REACTIONS_ARGS,
    where: createdUntil(until),
  }) satisfies Prisma.TeamMessageBoardPost$reactionsArgs;

export type ViewReactionRow = Prisma.TeamMessageBoardPostReactionGetPayload<{
  select: typeof VIEW_REACTION_SELECT;
}>;

type ViewTextReactionGroup = ConnectViewResources["textReactions"][string][number];

const LOCAL_REACTOR_KINDS: ReadonlyArray<ActorKind> = ["app", "agent", "imported"];

const crossingReactions = (rows: ReadonlyArray<ViewReactionRow>) =>
  Array.filter(
    rows,
    ({ actor }) => !(actor !== null && Array.contains(LOCAL_REACTOR_KINDS, actor.kind)),
  );

interface ViewReactor {
  readonly key: string;
  readonly name: string;
}

const actorReactor = (actor: NonNullable<ViewReactionRow["actor"]>) =>
  pipe(
    Option.liftPredicate(actor, hasActorIdentitySource),
    Option.map(actorIdentity),
    Option.map(
      (identity): ViewReactor => ({
        key: Option.getOrElse(identity.memberId, () => identity.id),
        name: Option.match(identity.external, {
          onNone: () => identity.name,
          onSome: ({ workspaceName }) =>
            externalDisplayName({ name: identity.name, workspaceName }),
        }),
      }),
    ),
  );

const reactorOf = ({ actor, createdByTeamMember }: ViewReactionRow) =>
  pipe(
    Option.fromNullable(actor),
    Option.flatMap(actorReactor),
    Option.orElse(() =>
      Option.map(
        Option.fromNullable(createdByTeamMember),
        ({ member }): ViewReactor => ({ key: member.id, name: userDisplayName(member.user) }),
      ),
    ),
  );

const aggregateReactions = (rows: ReadonlyArray<ViewReactionRow>) =>
  pipe(
    Array.dedupe(Array.map(rows, ({ emoji }) => emoji)),
    Array.filterMap((emoji) => {
      const reactors = pipe(
        Array.filter(rows, (row) => row.emoji === emoji),
        Array.filterMap(reactorOf),
        Array.dedupeWith((left, right) => left.key === right.key),
      );

      return Option.map(
        Option.liftPredicate(reactors, Array.isNonEmptyReadonlyArray),
        (present): ConnectViewReaction => ({
          emoji,
          count: present.length,
          names: Array.map(
            Array.take(present, CONNECT_VIEW_REACTION_NAME_LIMIT),
            ({ name }) => name,
          ),
        }),
      );
    }),
  );

export const wholeItemReactions = (reactions: ReadonlyArray<ViewReactionRow>) =>
  aggregateReactions(Array.filter(crossingReactions(reactions), ({ anchor }) => anchor === null));

const byAnchorStart = Order.mapInput(
  Order.number,
  (group: ViewTextReactionGroup) => group.anchor.start,
);

export const textReactionGroups = (reactions: ReadonlyArray<ViewReactionRow>) =>
  pipe(
    Array.filterMap(crossingReactions(reactions), (row) =>
      pipe(
        Option.fromNullable(row.anchor),
        Option.flatMap((value) => Either.getRight(decodeTextAnchor(value))),
        Option.map((decoded) => ({ key: textAnchorKey(decoded), anchor: decoded, row })),
      ),
    ),
    Array.groupBy(({ key }) => key),
    Record.values,
    Array.map((group): ViewTextReactionGroup => {
      const { key, anchor } = Array.headNonEmpty(group);

      return { key, anchor, reactions: aggregateReactions(Array.map(group, ({ row }) => row)) };
    }),
    Array.sort(byAnchorStart),
  );

export const reactionCustomEmojiIds = (reactions: ReadonlyArray<{ readonly emoji: string }>) =>
  Array.filterMap(reactions, ({ emoji }) =>
    pipe(
      Option.liftPredicate(emoji, String.startsWith(CUSTOM_REACTION_KEY_PREFIX)),
      Option.map(String.slice(CUSTOM_REACTION_KEY_PREFIX.length)),
      Option.filter(String.isNonEmpty),
    ),
  );
