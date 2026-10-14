import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import type { BlindKind } from "#evals/structuring/settled/blind/types";
import type { HeldoutKind } from "#evals/structuring/settled/heldout/types";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { Array, Option, pipe } from "effect";
import {
  conversationMessagesAt,
  goldTitleOf,
  nonEmptyMessages,
  peopleOf,
} from "#evals/structuring/cardTasks/conversation";
import { decisionChatMessages, decisionPeople } from "#evals/structuring/settled/decisionMessages";

const MINUTE_MS = 60_000;

const SELF_AGREEMENT = "sounds good to me, let's do that";

const PUSHBACK = "I don't think we should do this yet, it needs more thought";

export type SettledExampleKind =
  | "agreed"
  | "beforeAgreement"
  | "selfAgreement"
  | "pushback"
  | HeldoutKind
  | BlindKind;

export type SettledExampleSource = "decision" | "corpus" | "heldout" | "blind";

export interface SettledExample {
  readonly id: string;
  readonly source: SettledExampleSource;
  readonly kind: SettledExampleKind;
  readonly title: string;
  readonly people: People;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly expected: boolean;
  readonly expectedEvidence: ReadonlyArray<string>;
}

interface CorpusMomentOptions {
  readonly script: ChatScript;
  readonly moment: ChatScript["expectations"]["agreed"][number];
  readonly index: number;
}

const beforeSupport = (messages: ReadonlyArray<ChatMessage>, evidence: ReadonlyArray<string>) => {
  const backing = Array.filter(messages, ({ id }) => Array.contains(evidence, id));

  return pipe(
    Array.head(backing),
    Option.flatMap((proposal) =>
      Array.findFirstIndex(
        messages,
        ({ id, authorId }) => Array.contains(evidence, id) && authorId !== proposal.authorId,
      ),
    ),
    Option.flatMap((cut) => nonEmptyMessages(Array.take(messages, cut))),
  );
};

const corpusExamples = ({ script, moment, index }: CorpusMomentOptions) => {
  const { conversation, atMs, evidenceMessageIds } = moment;
  const messages = conversationMessagesAt({ script, conversation, atMs });
  const title = Option.getOrElse(goldTitleOf(script, conversation), () => conversation);
  const people = peopleOf(script);
  const earlierMoments = Array.filter(
    script.expectations.agreed,
    (other, otherIndex) => other.conversation === conversation && otherIndex !== index,
  );
  const base = { source: "corpus" as const, title, people };
  const id = `${script.id}/${conversation}@${atMs}`;
  const positive = Option.map(
    nonEmptyMessages(messages),
    (nonEmpty): SettledExample => ({
      ...base,
      id,
      kind: "agreed",
      messages: nonEmpty,
      expected: true,
      expectedEvidence: evidenceMessageIds,
    }),
  );
  const negative = Option.flatMap(beforeSupport(messages, evidenceMessageIds), (cut) =>
    Array.some(earlierMoments, (other) =>
      Array.every(other.evidenceMessageIds, (evidence) =>
        Array.some(cut, ({ id: kept }) => kept === evidence),
      ),
    )
      ? Option.none()
      : Option.some<SettledExample>({
          ...base,
          id: `${id}/before`,
          kind: "beforeAgreement",
          messages: cut,
          expected: false,
          expectedEvidence: [],
        }),
  );

  return [...Option.toArray(positive), ...Option.toArray(negative)];
};

export const corpusSettledExamples = () =>
  Array.flatMap(CORPUS, (script) =>
    Array.flatMap(script.expectations.agreed, (moment, index) =>
      corpusExamples({ script, moment, index }),
    ),
  );

const reply = (opener: ChatMessage, authorId: string, text: string): ChatMessage => ({
  ...opener,
  id: `${opener.id}-${authorId === opener.authorId ? "self" : "pushback"}`,
  authorId,
  createdAt: new Date(Date.parse(opener.createdAt) + MINUTE_MS).toISOString(),
  text,
  replyToId: opener.id,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
});

const decisionExamples = (fixture: DecisionEvalFixture) => {
  const messages = decisionChatMessages(fixture.conversation);
  const base = {
    source: "decision" as const,
    title: fixture.name,
    people: decisionPeople(fixture.conversation),
  };

  return Option.match(nonEmptyMessages(messages), {
    onNone: () => [],
    onSome: (nonEmpty): ReadonlyArray<SettledExample> => {
      const opener = Array.headNonEmpty(nonEmpty);
      const other = Array.findFirst(
        fixture.conversation.members,
        ({ memberId, kind }) => memberId !== opener.authorId && kind !== "app",
      );

      return [
        {
          ...base,
          id: fixture.name,
          kind: "agreed",
          messages: nonEmpty,
          expected: true,
          expectedEvidence: [],
        },
        {
          ...base,
          id: `${fixture.name}/self`,
          kind: "selfAgreement",
          messages: [opener, reply(opener, opener.authorId, SELF_AGREEMENT)],
          expected: false,
          expectedEvidence: [],
        },
        ...Option.toArray(
          Option.map(
            other,
            ({ memberId }): SettledExample => ({
              ...base,
              id: `${fixture.name}/pushback`,
              kind: "pushback",
              messages: [opener, reply(opener, memberId, PUSHBACK)],
              expected: false,
              expectedEvidence: [],
            }),
          ),
        ),
      ];
    },
  });
};

export const decisionSettledExamples = (fixtures: ReadonlyArray<DecisionEvalFixture>) =>
  Array.flatMap(
    Array.filter(fixtures, ({ expectation }) => expectation.expectedOutcome === "decided"),
    decisionExamples,
  );
