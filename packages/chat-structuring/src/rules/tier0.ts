import type { ChatMessage } from "#contract/index";
import type { MessageLabel, Placement, Tier0Options, Tier0Rule } from "./types.ts";
import { Array, HashSet, Match, Option, pipe } from "effect";
import { GREETING, isQuestionText, normalizedText, THANKS, wordsOf } from "#acts/index";
import { isAnchorReference, newConversationRef, SMALLTALK } from "#contract/index";

export const RULES_VERSION = "2026-10-13.1";

export const RULE_CONFIDENCE: Readonly<Record<Tier0Rule, number>> = {
  pinned: 1,
  card: 1,
  inlineReply: 0.95,
  reference: 0.9,
  greeting: 0.7,
};

const GREETING_MAX_WORDS = 6;

const NEW_KEY_MAX_LENGTH = 40;

const PROVISIONAL_RULES: ReadonlyArray<Tier0Rule> = ["greeting"];

export const anchoredKey = (prefix: string, id: string) =>
  newConversationRef(
    `${prefix}-${id.replace(/[^A-Za-z0-9_-]/g, "-")}`.slice(0, NEW_KEY_MAX_LENGTH),
  );

interface PlaceOptions {
  readonly message: ChatMessage;
  readonly rule: Tier0Rule;
  readonly conversation: string;
  readonly provisional?: boolean;
}

const place = ({ message, rule, conversation, provisional = false }: PlaceOptions): Placement => ({
  messageId: message.id,
  conversation,
  confidence: RULE_CONFIDENCE[rule],
  provisional: provisional || Array.contains(PROVISIONAL_RULES, rule),
  pinned: rule === "pinned" || rule === "card",
  overridable: rule === "inlineReply",
  source: `tier0:${rule}`,
  batch: Option.none(),
});

const labelOf = ({ context }: Tier0Options, messageId: string) =>
  Option.fromNullable(context.labels.get(messageId));

const isFiled = (label: MessageLabel) => label.conversation !== SMALLTALK;

export const pinnedPlacement = (options: Tier0Options) => {
  const { message, context } = options;
  const pane = Option.flatMap(Option.fromNullable(context.anchors.get(message.id)), (anchor) =>
    anchor._tag === "Pane" ? Option.some(anchor.conversation) : Option.none(),
  );
  const thread = Option.map(Option.fromNullable(message.threadRootId), (rootId) =>
    pipe(
      labelOf(options, rootId),
      Option.filter(isFiled),
      Option.map(({ conversation }) => conversation),
      Option.getOrElse(() => anchoredKey("thread", rootId)),
    ),
  );

  return Option.map(
    Option.orElse(pane, () => thread),
    (conversation) => place({ message, rule: "pinned", conversation }),
  );
};

const cardPlacement = ({ message, context }: Tier0Options) =>
  Option.flatMap(Option.fromNullable(context.anchors.get(message.id)), (anchor) =>
    Match.value(anchor).pipe(
      Match.tagsExhaustive({
        Pane: () => Option.none<string>(),
        RunCard: ({ runId, conversation }) =>
          Option.some(Option.getOrElse(conversation, () => anchoredKey("run", runId))),
        CallCard: ({ callId }) => Option.some(anchoredKey("call", callId)),
      }),
      Option.map((conversation) => place({ message, rule: "card", conversation })),
    ),
  );

const inlineReplyPlacement = (options: Tier0Options) =>
  pipe(
    Option.fromNullable(options.message.replyToId),
    Option.flatMap((parentId) => labelOf(options, parentId)),
    Option.filter(isFiled),
    Option.map(({ conversation, provisional }) =>
      place({ message: options.message, rule: "inlineReply", conversation, provisional }),
    ),
  );

const referencePlacement = ({ message, liveCards }: Tier0Options) => {
  const references = HashSet.fromIterable(Array.filter(message.references, isAnchorReference));
  const matching = Array.filter(liveCards, (card) =>
    Array.some(card.references, (reference) => HashSet.has(references, reference)),
  );

  return Option.map(
    Option.liftPredicate(matching, (cards) => cards.length === 1),
    ([card]) => place({ message, rule: "reference", conversation: card.id }),
  );
};

const greetingPlacement = ({ message }: Tier0Options) => {
  const normalized = normalizedText(message.text);
  const greets = GREETING.test(normalized) || THANKS.test(normalized);
  const short = wordsOf(message.text).length <= GREETING_MAX_WORDS;

  return greets && short && !isQuestionText(message.text)
    ? Option.some(place({ message, rule: "greeting", conversation: SMALLTALK }))
    : Option.none<Placement>();
};

const RULES: ReadonlyArray<
  readonly [Tier0Rule, (options: Tier0Options) => Option.Option<Placement>]
> = [
  ["pinned", pinnedPlacement],
  ["card", cardPlacement],
  ["inlineReply", inlineReplyPlacement],
  ["reference", referencePlacement],
  ["greeting", greetingPlacement],
];

export const tier0 = (options: Tier0Options) =>
  Array.reduce(RULES, Option.none<Placement>(), (found, [rule, apply]) =>
    Option.orElse(found, () =>
      options.mode === "firm" && Array.contains(PROVISIONAL_RULES, rule)
        ? Option.none<Placement>()
        : apply(options),
    ),
  );
