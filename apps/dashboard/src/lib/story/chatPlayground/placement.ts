// i18n-ignore-file: storybook playground
import type {
  ChatScript,
  FakeStructuringEvent,
  ScriptCorrection,
} from "@reintersect/chat-structuring";
import type {
  ConversationPhase,
  MessageFiling,
  ProactiveFeedback,
} from "@reintersect/effect/schema";
import type { FakeStreamRow } from "./chatRowFixtures";
import { eventsUntil, isAck, isEventKind, SMALLTALK } from "@reintersect/chat-structuring";
import { Array, Option, pipe } from "effect";
import { conversationOfPost } from "./chatRowFixtures";

export interface LocalMessage {
  readonly id: string;
  readonly atMs: number;
  readonly personId: string;
  readonly text: string;
  readonly conversation: string | null;
  readonly filing: MessageFiling;
  readonly replyToId: string | null;
}

export interface LocalReaction {
  readonly messageId: string;
  readonly personId: string;
  readonly emoji: string;
}

export interface LocalStatus {
  readonly phase: ConversationPhase;
  readonly atMs: number;
}

export interface LocalProactive {
  readonly dismissedAt: number | null;
  readonly feedback: ProactiveFeedback | null;
}

export interface LocalEdits {
  readonly sent: ReadonlyArray<LocalMessage>;
  readonly moves: ReadonlyMap<string, string | null>;
  readonly statuses: ReadonlyMap<string, LocalStatus>;
  readonly dismissed: ReadonlySet<string>;
  readonly reactions: ReadonlyArray<LocalReaction>;
  readonly renames: ReadonlyMap<string, string>;
  readonly merges: ReadonlyMap<string, string>;
  readonly proactive: ReadonlyMap<string, LocalProactive>;
}

export interface Placement {
  readonly conversation: string | null;
  readonly filing: MessageFiling;
}

export interface PlacementInput {
  readonly script: ChatScript;
  readonly events: ReadonlyArray<FakeStructuringEvent>;
  readonly atMs: number;
  readonly local: LocalEdits;
}

export const NO_LOCAL_EDITS: LocalEdits = {
  sent: [],
  moves: new Map(),
  statuses: new Map(),
  dismissed: new Set(),
  reactions: [],
  renames: new Map(),
  merges: new Map(),
  proactive: new Map(),
};

const MERGE_DEPTH_MAX = 16;

export const mergedInto = (merges: ReadonlyMap<string, string>, conversation: string) =>
  Array.reduce(
    Array.range(1, MERGE_DEPTH_MAX),
    conversation,
    (current) => merges.get(current) ?? current,
  );

const withMerges = (merges: ReadonlyMap<string, string>, placement: Placement): Placement =>
  placement.conversation === null
    ? placement
    : { ...placement, conversation: mergedInto(merges, placement.conversation) };

const PENDING: Placement = { conversation: null, filing: "pending" };

export const scriptCorrections = (script: ChatScript, atMs: number) =>
  Array.filter(eventsUntil(script, atMs), isEventKind("correction"));

const correctedMoves = (corrections: ReadonlyArray<ScriptCorrection>) =>
  new Map(
    Array.filterMap(
      corrections,
      ({ correction }): Option.Option<readonly [string, string | null]> => {
        if (correction.action === "move")
          return Option.some([correction.messageId, correction.to] as const);
        if (correction.action === "unfile")
          return Option.some([correction.messageId, null] as const);

        return Option.none();
      },
    ),
  );

const fromStructurer = (event: FakeStructuringEvent | undefined): Placement => {
  if (event?.kind === "smalltalk") return { conversation: null, filing: "machine" };
  if (event?.kind === "moved") {
    return { conversation: event.to === SMALLTALK ? null : event.to, filing: "machine" };
  }
  if (event?.kind === "filed") {
    return {
      conversation: event.conversation,
      filing: event.pass === "explicit" ? "explicit" : "machine",
    };
  }

  return PENDING;
};

export const placementsAt = ({ script, events, atMs, local }: PlacementInput) => {
  const latest = new Map(
    Array.filterMap(
      Array.filter(events, (event) => event.atMs <= atMs),
      (event) =>
        event.kind === "filed" || event.kind === "smalltalk" || event.kind === "moved"
          ? Option.some([event.messageId, event] as const)
          : Option.none(),
    ),
  );
  const moves = new Map([...correctedMoves(scriptCorrections(script, atMs)), ...local.moves]);

  return (messageId: string): Placement =>
    withMerges(
      local.merges,
      moves.has(messageId)
        ? { conversation: moves.get(messageId) ?? null, filing: "corrected" }
        : fromStructurer(latest.get(messageId)),
    );
};

export const localPlacement = (
  { conversation, filing }: LocalMessage,
  merges: ReadonlyMap<string, string>,
): Placement => withMerges(merges, { conversation, filing });

interface LocalPlacementInput {
  readonly local: LocalEdits;
  readonly stream: ReadonlyArray<FakeStreamRow>;
}

const filedConversation = (entry: FakeStreamRow | undefined) =>
  pipe(
    Option.fromNullable(entry?.message?.postId),
    Option.map(conversationOfPost),
    Option.getOrNull,
  );

const tierZeroConversation = (message: LocalMessage, stream: ReadonlyArray<FakeStreamRow>) => {
  if (message.replyToId !== null) {
    return filedConversation(stream.find((entry) => entry.message?.id === message.replyToId));
  }
  if (isAck(message.text)) return null;

  const ownEntryId = stream.find((entry) => entry.message?.id === message.id)?.id;

  return filedConversation(
    stream.findLast(
      (entry) =>
        (ownEntryId === undefined || entry.id < ownEntryId) &&
        entry.message?.id !== message.id &&
        (entry.message?.postId ?? null) !== null,
    ),
  );
};

export const placeLocalMessages = ({ local, stream }: LocalPlacementInput): LocalEdits => ({
  ...local,
  sent: Array.map(
    local.sent,
    (message): LocalMessage =>
      message.filing === "pending"
        ? { ...message, conversation: tierZeroConversation(message, stream), filing: "machine" }
        : message,
  ),
});
