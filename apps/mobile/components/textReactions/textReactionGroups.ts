import type { ReactionActor } from "@/components/reactions/reactionActors";
import type {
  TextReactionGroup,
  TextReactionGroupRow,
  TextReactionSourceRow,
} from "@/components/textReactions/types";
import { m } from "@reintersect/copy/messages";
import { profileName } from "@reintersect/effect/clientUtils";
import { decodeTextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Number, Option, Order, pipe, Record } from "effect";
import { teamReactionActor } from "@/components/reactions/reactionActors";

const NAMED_ACTORS = 2;
const MARKER_MAX_EMOJIS = 3;
const MARKER_EMOJIS_WITH_OVERFLOW = 2;

const anchoredRow = (reaction: TextReactionSourceRow) =>
  pipe(
    Option.fromNullable(reaction.anchor),
    Option.flatMap((value) => Either.getRight(decodeTextAnchor(value))),
    Option.map((anchor) => ({ key: textAnchorKey(anchor), anchor, reaction })),
  );

const groupRows = (
  reactions: readonly TextReactionSourceRow[],
  myMemberId: string,
): TextReactionGroupRow[] =>
  pipe(
    Array.groupBy(reactions, (reaction) => reaction.emoji),
    Record.values,
    Array.map((rows) => {
      const actors = Array.dedupeWith(
        Array.map(rows, teamReactionActor),
        (left, right) => left.memberId !== undefined && left.memberId === right.memberId,
      );

      return {
        emoji: rows[0].emoji,
        actors,
        myReactionId: pipe(
          Array.findFirst(rows, (row) => teamReactionActor(row).memberId === myMemberId),
          Option.map(({ id }) => id),
          Option.getOrNull,
        ),
      };
    }),
  );

const byDocumentPosition = Order.mapInput(
  Order.number,
  (group: TextReactionGroup) => group.anchor.start,
);

interface GroupTextReactionsOptions {
  reactions: readonly TextReactionSourceRow[];
  myMemberId: string;
}

export const groupTextReactions = ({ reactions, myMemberId }: GroupTextReactionsOptions) =>
  pipe(
    Array.filterMap(reactions, anchoredRow),
    Array.groupBy(({ key }) => key),
    Record.values,
    Array.map(
      (members): TextReactionGroup => ({
        key: members[0].key,
        anchor: members[0].anchor,
        rows: groupRows(
          Array.map(members, ({ reaction }) => reaction),
          myMemberId,
        ),
      }),
    ),
    Array.sort(byDocumentPosition),
  );

interface SummarizeReactorsOptions {
  actors: readonly ReactionActor[];
  myMemberId: string;
}

const actorName = (actor: ReactionActor, myMemberId: string) =>
  actor.memberId === myMemberId
    ? m.common_labels_you()
    : profileName(actor, m.text_reactions_unknown_reactor());

export const summarizeReactors = ({ actors, myMemberId }: SummarizeReactorsOptions) => {
  const [first = "", second] = Array.map(Array.take(actors, NAMED_ACTORS), (actor) =>
    actorName(actor, myMemberId),
  );
  const remaining = actors.length - NAMED_ACTORS;

  if (second === undefined) return first;
  if (remaining > 0) return m.text_reactions_summary_more({ first, second, count: remaining });

  return m.text_reactions_summary_pair({ first, second });
};

const byReactorCount = Order.reverse(
  Order.mapInput(Order.number, (row: TextReactionGroupRow) => row.actors.length),
);

export const markerStack = (rows: readonly TextReactionGroupRow[]) => {
  const ranked = Array.map(Array.sort(rows, byReactorCount), ({ emoji }) => emoji);
  const count = Number.sumAll(Array.map(rows, (row) => row.actors.length));

  if (ranked.length <= MARKER_MAX_EMOJIS) return { emojis: ranked, overflow: 0, count };

  return {
    emojis: Array.take(ranked, MARKER_EMOJIS_WITH_OVERFLOW),
    overflow: ranked.length - MARKER_EMOJIS_WITH_OVERFLOW,
    count,
  };
};
