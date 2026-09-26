import type { TeamReactionRow, TextReactionGroup, TextReactionGroupRow } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { profileName } from "@reintersect/effect/clientUtils";
import { decodeTextAnchor, type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";
import { Array, Either, Option, Order, pipe, Record } from "effect";
import {
  groupReactionActors,
  type ReactionActor,
  teamReactionActor,
} from "$lib/components/reactions/reactionActors";

export const TEXT_REACTION_NAMED_ACTORS = 2;

interface GroupTextReactionsOptions {
  reactions: readonly TeamReactionRow[];
  viewerUserId: string | undefined;
}

interface AnchoredReaction {
  key: string;
  anchor: TextAnchor;
  reaction: TeamReactionRow;
}

interface OrphanedTextAnchorKeysOptions {
  groups: readonly TextReactionGroup[];
  resolvedKeys: ReadonlySet<string> | null;
}

interface SummarizeReactorsOptions {
  actors: readonly ReactionActor[];
  viewerUserId: string | undefined;
}

const anchoredReaction = (reaction: TeamReactionRow) =>
  pipe(
    Option.fromNullable(reaction.anchor),
    Option.flatMap((value) => Either.getRight(decodeTextAnchor(value))),
    Option.map((anchor): AnchoredReaction => ({ key: textAnchorKey(anchor), anchor, reaction })),
  );

const isViewerReaction = (reaction: TeamReactionRow, viewerUserId: string | undefined) =>
  viewerUserId !== undefined && reaction.createdByTeamMember?.member?.user?.id === viewerUserId;

const groupRows = (
  reactions: readonly TeamReactionRow[],
  viewerUserId: string | undefined,
): TextReactionGroupRow[] =>
  Array.map(groupReactionActors(reactions, teamReactionActor), ({ emoji, actors }) => ({
    emoji,
    actors,
    myReactionId: pipe(
      Array.findFirst(
        reactions,
        (reaction) => reaction.emoji === emoji && isViewerReaction(reaction, viewerUserId),
      ),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  }));

const byDocumentPosition = Order.mapInput(
  Order.number,
  (group: TextReactionGroup) => group.anchor.start,
);

export const groupTextReactions = ({ reactions, viewerUserId }: GroupTextReactionsOptions) =>
  pipe(
    Array.filterMap(reactions, anchoredReaction),
    Array.groupBy(({ key }) => key),
    Record.values,
    Array.map(
      (members): TextReactionGroup => ({
        key: members[0].key,
        anchor: members[0].anchor,
        rows: groupRows(
          Array.map(members, ({ reaction }) => reaction),
          viewerUserId,
        ),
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

const actorName = (actor: ReactionActor, viewerUserId: string | undefined) =>
  viewerUserId !== undefined && actor.userId === viewerUserId
    ? m.common_labels_you()
    : profileName(actor, m.text_reactions_unknown_reactor());

export const summarizeReactors = ({ actors, viewerUserId }: SummarizeReactorsOptions) => {
  const [first = "", second] = Array.map(Array.take(actors, TEXT_REACTION_NAMED_ACTORS), (actor) =>
    actorName(actor, viewerUserId),
  );
  const remaining = actors.length - TEXT_REACTION_NAMED_ACTORS;

  if (second === undefined) return first;
  if (remaining > 0) return m.text_reactions_summary_more({ first, second, count: remaining });

  return m.text_reactions_summary_pair({ first, second });
};
