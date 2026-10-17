// i18n-ignore-file: storybook playground
import type {
  ChatReaction,
  ChatScript,
  FakeStructuringEvent,
  Gold,
} from "@reintersect/chat-structuring";
import type {
  CardDetailSource,
  NudgeSource,
  ProactiveRelatedSource,
} from "$lib/components/circleChat/rowSources";
import type { FiledMessage } from "./cards";
import type { FakeStreamRow, FixturePerson } from "./chatRowFixtures";
import type { LocalEdits, Placement } from "./placement";
import {
  chatMessagesAt,
  eventsUntil,
  isEventKind,
  labelsAt,
  scriptMessages,
} from "@reintersect/chat-structuring";
import { Array, Option, Order, pipe } from "effect";
import { callRows } from "./callRows";
import { cardsAt } from "./cards";
import {
  citedRow,
  entryIdOf,
  memberIdOf,
  messageEntry,
  messageSource,
  nudgeRow,
  postIdOf,
  reactionRow,
} from "./chatRowFixtures";
import { localPlacement, placementsAt } from "./placement";
import { proactiveRelatedCards, proactiveRows } from "./proactiveRows";

export interface ProjectionInput {
  readonly script: ChatScript;
  readonly events: ReadonlyArray<FakeStructuringEvent>;
  readonly atMs: number;
  readonly local: LocalEdits;
  readonly viewer: string;
}

export interface Projection {
  readonly stream: ReadonlyArray<FakeStreamRow>;
  readonly cards: ReadonlyArray<CardDetailSource>;
  readonly relatedCards: ReadonlyArray<ProactiveRelatedSource>;
  readonly nudges: ReadonlyArray<NudgeSource>;
  readonly gold: ReadonlyMap<string, Gold>;
  readonly predicted: ReadonlyMap<string, Gold>;
}

interface Visible {
  readonly commentId: string;
  readonly atMs: number;
  readonly person: FixturePerson;
  readonly text: string;
  readonly replyToId: string | null;
  readonly reactions: ReadonlyArray<ChatReaction>;
  readonly placement: Placement;
  readonly editedAtMs: number | null;
}

interface Scope extends ProjectionInput {
  readonly at: (ms: number) => number;
  readonly personOf: (id: string) => FixturePerson;
}

interface StreamInput {
  readonly scope: Scope;
  readonly visible: ReadonlyArray<Visible>;
  readonly cards: ReadonlyMap<string, CardDetailSource>;
}

const byTime = Order.mapInput(Order.number, ({ atMs }: { readonly atMs: number }) => atMs);

const byId = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

export const commentIdOf = (script: ChatScript, id: string) => `${script.id}.${id}`;

const scriptedMessages = (scope: Scope) => {
  const { script, atMs } = scope;
  const sources = new Map(
    Array.map(scriptMessages(script), (message) => [message.id, message] as const),
  );
  const placementOf = placementsAt(scope);
  const editedAt = new Map(
    Array.map(
      Array.filter(eventsUntil(script, atMs), isEventKind("edit")),
      (edit) => [edit.messageId, edit.atMs] as const,
    ),
  );

  return Array.filterMap(chatMessagesAt(script, atMs), (message) =>
    Option.map(
      Option.fromNullable(sources.get(message.id)),
      (source): Visible => ({
        commentId: commentIdOf(script, message.id),
        atMs: source.atMs,
        person: scope.personOf(message.authorId),
        text: message.text,
        replyToId: message.replyToId === undefined ? null : commentIdOf(script, message.replyToId),
        reactions: message.reactions,
        placement: placementOf(message.id),
        editedAtMs: editedAt.get(message.id) ?? null,
      }),
    ),
  );
};

const nextFreeMs = (taken: ReadonlySet<number>, from: number): number =>
  taken.has(from) ? nextFreeMs(taken, from + 1) : from;

const sendStamps = ({ script, local }: Scope) => {
  const taken = new Set(Array.map(scriptMessages(script), (message) => message.atMs));
  const [, stamps] = Array.mapAccum(local.sent, -1, (previous, message) => {
    const stamp = nextFreeMs(taken, Math.max(message.atMs, previous + 1));

    return [stamp, stamp] as const;
  });

  return stamps;
};

const sentMessages = (scope: Scope) =>
  Array.filterMap(Array.zip(scope.local.sent, sendStamps(scope)), ([message, stampMs]) =>
    message.atMs <= scope.atMs
      ? Option.some<Visible>({
          commentId: message.id,
          atMs: stampMs,
          person: scope.personOf(message.personId),
          text: message.text,
          replyToId: message.replyToId,
          reactions: [],
          placement: localPlacement(message, scope.local.merges),
          editedAtMs: null,
        })
      : Option.none(),
  );

const reactionsOf = (scope: Scope, message: Visible) => [
  ...Array.flatMap(message.reactions, ({ emoji, actorIds }) =>
    Array.map(actorIds, (actorId) =>
      reactionRow({
        id: `${message.commentId}.${emoji}.${actorId}`,
        emoji,
        person: scope.personOf(actorId),
      }),
    ),
  ),
  ...Array.filterMap(scope.local.reactions, (reaction) =>
    reaction.messageId === message.commentId
      ? Option.some(
          reactionRow({
            id: `${message.commentId}.${reaction.emoji}.${reaction.personId}.local`,
            emoji: reaction.emoji,
            person: scope.personOf(reaction.personId),
          }),
        )
      : Option.none(),
  ),
];

const streamMessages = ({ scope, visible }: StreamInput) => {
  const byComment = new Map(Array.map(visible, (message) => [message.commentId, message] as const));
  const entryOf = (message: Visible) => entryIdOf(scope.at(message.atMs), message.commentId);
  const cited = (message: Visible) =>
    citedRow({
      id: message.commentId,
      person: message.person,
      text: message.text,
      createdAt: scope.at(message.atMs),
    });

  return Array.map(visible, (message) => {
    const { conversation } = message.placement;

    return messageEntry(
      entryOf(message),
      messageSource({
        id: message.commentId,
        person: message.person,
        text: message.text,
        createdAt: scope.at(message.atMs),
        postId: conversation === null ? null : postIdOf(conversation),
        filing: message.placement.filing,
        editedAt: message.editedAtMs === null ? null : scope.at(message.editedAtMs),
        replyTo: pipe(
          Option.fromNullable(message.replyToId),
          Option.flatMap((id) => Option.fromNullable(byComment.get(id))),
          Option.map((target) => ({ ...cited(target), streamEntry: { id: entryOf(target) } })),
          Option.getOrUndefined,
        ),
        reactions: reactionsOf(scope, message),
      }),
    );
  });
};

const nudgeRows = ({ scope, visible, cards }: StreamInput) => {
  const viewerMember = memberIdOf(scope.viewer);
  const byComment = new Map(Array.map(visible, (message) => [message.commentId, message] as const));

  return Array.filterMap(Array.fromIterable(cards.values()), (card) =>
    card.phase === "agreed" &&
    Array.some(card.members, (member) => member.participant && member.memberId === viewerMember)
      ? pipe(
          Option.fromNullable(card.agreedMessageId),
          Option.flatMap((id) => Option.fromNullable(byComment.get(id))),
          Option.map((message) =>
            nudgeRow(card, {
              agreedMessage: citedRow({
                id: message.commentId,
                person: message.person,
                text: message.text,
                createdAt: scope.at(message.atMs),
              }),
              dismissed: scope.local.dismissed.has(card.id),
            }),
          ),
        )
      : Option.none(),
  );
};

export const project = (input: ProjectionInput): Projection => {
  const people = new Map(Array.map(input.script.people, (person) => [person.id, person] as const));
  const scope: Scope = {
    ...input,
    at: (ms) => Date.parse(input.script.startAt) + ms,
    personOf: (id) => people.get(id) ?? { id, name: id, kind: "member" },
  };
  const visible = Array.sort([...scriptedMessages(scope), ...sentMessages(scope)], byTime);
  const filed = Array.filterMap(visible, (message) =>
    Option.map(
      Option.fromNullable(message.placement.conversation),
      (conversation): FiledMessage => ({
        commentId: message.commentId,
        atMs: message.atMs,
        createdAt: scope.at(message.atMs),
        person: message.person,
        text: message.text,
        conversation,
      }),
    ),
  );
  const cards = cardsAt({ ...input, filed, people });
  const streamInput = { scope, visible, cards };
  const proactiveInput = { ...scope, cards, filed };

  return {
    stream: Array.sort(
      [...streamMessages(streamInput), ...callRows(scope), ...proactiveRows(proactiveInput)],
      byId,
    ),
    cards: Array.fromIterable(cards.values()),
    relatedCards: proactiveRelatedCards(proactiveInput),
    nudges: nudgeRows(streamInput),
    gold: new Map(
      Array.map(
        scriptMessages(input.script),
        (message) => [commentIdOf(input.script, message.id), message.gold] as const,
      ),
    ),
    predicted: new Map(
      Array.map(
        Array.fromIterable(labelsAt(input.events, input.atMs)),
        ([id, label]) => [commentIdOf(input.script, id), label] as const,
      ),
    ),
  };
};
