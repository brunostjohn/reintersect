import type { TextReactionGroup, TextReactionGroupRow, TextReactionSourceRow } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { profileName } from "@reintersect/effect/clientUtils";
import { decodeTextAnchor, type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option, Order, pipe, Record } from "effect";
import { groupReactionActors, type ReactionActor } from "$lib/components/reactions/reactionActors";

export const TEXT_REACTION_NAMED_ACTORS = 2;

interface GroupTextReactionsOptions<Row extends TextReactionSourceRow> {
  reactions: readonly Row[];
  actorOf: (row: Row) => ReactionActor;
  viewerKey: string | undefined;
  keyPrefix?: string;
}

interface AnchoredReaction<Row extends TextReactionSourceRow> {
  key: string;
  anchor: TextAnchor;
  reaction: Row;
}

interface GroupRowsOptions<Row extends TextReactionSourceRow> {
  reactions: readonly Row[];
  actorOf: (row: Row) => ReactionActor;
  viewerKey: string | undefined;
}

interface OrphanedTextAnchorKeysOptions {
  groups: readonly TextReactionGroup[];
  resolvedKeys: ReadonlySet<string> | null;
}

interface SummarizeReactorsOptions {
  actors: readonly ReactionActor[];
  viewerKey: string | undefined;
}

const anchoredReaction = <Row extends TextReactionSourceRow>(reaction: Row, keyPrefix: string) =>
  pipe(
    Option.fromNullable(reaction.anchor),
    Option.flatMap((value) => Either.getRight(decodeTextAnchor(value))),
    Option.map(
      (anchor): AnchoredReaction<Row> => ({
        key: `${keyPrefix}${textAnchorKey(anchor)}`,
        anchor,
        reaction,
      }),
    ),
  );

const groupRows = <Row extends TextReactionSourceRow>({
  reactions,
  actorOf,
  viewerKey,
}: GroupRowsOptions<Row>): TextReactionGroupRow[] =>
  Array.map(groupReactionActors(reactions, actorOf), ({ emoji, actors }) => ({
    emoji,
    actors,
    myReactionId: pipe(
      Array.findFirst(
        reactions,
        (reaction) =>
          reaction.emoji === emoji &&
          viewerKey !== undefined &&
          actorOf(reaction).userId === viewerKey,
      ),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  }));

const byDocumentPosition = Order.mapInput(
  Order.number,
  (group: TextReactionGroup) => group.anchor.start,
);

export const groupTextReactions = <Row extends TextReactionSourceRow>({
  reactions,
  actorOf,
  viewerKey,
  keyPrefix = "",
}: GroupTextReactionsOptions<Row>) =>
  pipe(
    Array.filterMap(reactions, (reaction) => anchoredReaction(reaction, keyPrefix)),
    Array.groupBy(({ key }) => key),
    Record.values,
    Array.map(
      (members): TextReactionGroup => ({
        key: members[0].key,
        anchor: members[0].anchor,
        rows: groupRows({
          reactions: Array.map(members, ({ reaction }) => reaction),
          actorOf,
          viewerKey,
        }),
      }),
    ),
    Array.sort(byDocumentPosition),
  );

export const orphanedTextAnchorKeys = ({
  groups,
  resolvedKeys,
}: OrphanedTextAnchorKeysOptions): ReadonlySet<string> =>
  resolvedKeys === null
    ? new Set()
    : new Set(
        Array.filterMap(groups, ({ key }) =>
          resolvedKeys.has(key) ? Option.none() : Option.some(key),
        ),
      );

const actorName = (actor: ReactionActor, viewerKey: string | undefined) =>
  viewerKey !== undefined && actor.userId === viewerKey
    ? m.common_labels_you()
    : profileName(actor, m.text_reactions_unknown_reactor());

export const summarizeReactors = ({ actors, viewerKey }: SummarizeReactorsOptions) => {
  const [first = "", second] = Array.map(Array.take(actors, TEXT_REACTION_NAMED_ACTORS), (actor) =>
    actorName(actor, viewerKey),
  );
  const remaining = actors.length - TEXT_REACTION_NAMED_ACTORS;

  if (second === undefined) return first;
  if (remaining > 0) return m.text_reactions_summary_more({ first, second, count: remaining });

  return m.text_reactions_summary_pair({ first, second });
};
