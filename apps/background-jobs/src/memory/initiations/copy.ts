import type { AgentInitiationTrigger } from "@reintersect/effect/services";
import { serializeAgentMention } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, pipe } from "effect";

export const INITIATION_TITLES = {
  commitment_due: "From your agent: a commitment is due today",
  core_fact_expiring: "From your agent: something you told me is about to expire",
  work_fact_conflict: "From your agent: two work facts disagree",
  memory_clarification: "From your agent: who is handing this role over?",
  call_note: "From your agent: a note someone left you in a call",
  circle_private_reply: "From your agent: what you asked about in a circle",
} as const satisfies Record<AgentInitiationTrigger, string>;

export const INITIATION_NOTIFICATION_BODIES = {
  commitment_due: "a commitment you recorded is due today",
  core_fact_expiring: "something you told your agent is about to stop being true",
  work_fact_conflict: "two things the team recorded don't agree",
  memory_clarification: "your agent has a question about a handover",
  call_note: "someone left you a note in a call",
  circle_private_reply: "your agent sent you what it found",
} as const satisfies Record<AgentInitiationTrigger, string>;

export const CLARIFICATION_QUOTE_MAX_CHARS = 240;

const SENTENCE_BREAK = /(?<=[.!?])\s+/u;

const NEWLINE_RUN = /\s*\n+\s*/gu;

const clipQuote = (text: string) =>
  text.length <= CLARIFICATION_QUOTE_MAX_CHARS
    ? text
    : `${text.slice(0, CLARIFICATION_QUOTE_MAX_CHARS).trimEnd()}...`;

export interface HandoverQuoteOptions {
  readonly holderName: string;
  readonly role: string;
  readonly text: string;
}

export const handoverQuote = ({ holderName, role, text }: HandoverQuoteOptions) => {
  const lines = pipe(
    text.replace(NEWLINE_RUN, "\n").split("\n"),
    Array.flatMap((line) => line.split(SENTENCE_BREAK)),
    Array.map((line) => line.trim()),
    Array.filter((line) => line.length > 0),
  );
  const mentioning = (values: ReadonlyArray<string>) => {
    const needles = pipe(
      values,
      Array.map((value) => value.trim().toLowerCase()),
      Array.filter((value) => value.length > 0),
    );

    return Array.findFirst(lines, (line) =>
      Array.some(needles, (needle) => line.toLowerCase().includes(needle)),
    );
  };

  return pipe(
    mentioning([holderName, ...holderName.split(" ")]),
    Option.orElse(() => mentioning([role])),
    Option.orElse(() => Array.head(lines)),
    Option.map(clipQuote),
  );
};

const mention = (itemType: "person" | "circle" | "post", id: string, fallback: string) =>
  serializeAgentMention({ itemType, id }) ?? fallback;

export interface ClarificationOpenerOptions {
  readonly authorName: string;
  readonly circleId: string;
  readonly circleName: string;
  readonly memberId: string;
  readonly question: string;
  readonly quote: string;
}

export const clarificationOpener = ({
  authorName,
  circleId,
  circleName,
  memberId,
  question,
  quote,
}: ClarificationOpenerOptions) =>
  [
    `${mention("person", memberId, authorName)} in ${mention("circle", circleId, circleName)} you wrote:`,
    `> ${quote}`,
    question,
  ].join("\n\n");

export interface ClarificationBriefOptions {
  readonly authorName: string;
  readonly candidateNames: ReadonlyArray<string>;
  readonly circleId: string;
  readonly circleName: string;
  readonly newHolderName: string;
  readonly postId: string;
  readonly postTitle: string;
  readonly question: string;
  readonly quote: string;
  readonly role: string;
}

export const clarificationBrief = ({
  authorName,
  candidateNames,
  circleId,
  circleName,
  newHolderName,
  postId,
  postTitle,
  question,
  quote,
  role,
}: ClarificationBriefOptions) =>
  [
    `Your agent opened this conversation about ${mention("post", postId, postTitle)} in ${mention("circle", circleId, circleName)}.`,
    `${authorName} wrote "${quote}" there, handing ${role} to ${newHolderName} without saying who is handing it over.`,
    Array.isNonEmptyReadonlyArray(candidateNames)
      ? `It could be ${Array.join(candidateNames, " or ")}.`
      : "Nobody on record holds it.",
    `Your agent has already asked "${question}" in the opening message. Do not ask it again. When the answer comes, say thanks in one sentence and stop there. Don't mention memory and don't say this was automatic.`,
  ].join(" ");

export interface InitiationFact {
  readonly date: string;
  readonly text: string;
}

interface OneFactOptions {
  readonly fact: InitiationFact;
  readonly firstName: string;
}

interface NotesOptions {
  readonly facts: Array.NonEmptyReadonlyArray<InitiationFact>;
  readonly firstName: string;
}

interface TwoFactOptions {
  readonly firstName: string;
  readonly left: InitiationFact;
  readonly right: InitiationFact;
}

const commitmentBody = ({ fact, firstName }: OneFactOptions) =>
  `Your agent opened this conversation for ${firstName}. A commitment they recorded is due today: "${fact.text}" (recorded ${fact.date}). Write the opener yourself: remind them in one or two sentences, ask whether it's done or what's in the way, and stop there. Don't mention memory, don't say this was automatic, and don't add anything else.`;

const expiringBody = ({ fact, firstName }: OneFactOptions) =>
  `Your agent opened this conversation for ${firstName}. Something they told you stops being true on ${fact.date}: "${fact.text}". Write the opener yourself: say what's about to lapse in one sentence, ask whether it still holds or what replaces it, and stop there. Don't mention memory and don't say this was automatic.`;

const conflictBody = ({ firstName, left, right }: TwoFactOptions) =>
  `Your agent opened this conversation for ${firstName}. Two things the team recorded don't agree: "${left.text}" (${left.date}) and "${right.text}" (${right.date}). Write the opener yourself: lay out the two versions in plain words, ask which one is right today, and stop there. Don't name who said what, don't mention memory, and don't say this was automatic.`;

const quotedFact = ({ date, text }: InitiationFact) => `"${text}" (${date})`;

const callNoteBody = ({ facts, firstName }: NotesOptions) =>
  facts.length === 1
    ? `Your agent opened this conversation for ${firstName}. Someone left them a note during a call: ${Array.join(Array.map(facts, quotedFact), "; ")}. Write the opener yourself: pass the note on in plain words, saying who left it, ask whether they need anything to act on it, and stop there. Don't mention memory and don't say this was automatic.`
    : `Your agent opened this conversation for ${firstName}. People left them notes during calls: ${Array.join(Array.map(facts, quotedFact), "; ")}. Write the opener yourself: pass each note on in plain words, saying who left it, ask whether they need anything to act on them, and stop there. Don't mention memory and don't say this was automatic.`;

export interface InitiationBodyOptions {
  readonly facts: ReadonlyArray<InitiationFact>;
  readonly firstName: string;
  readonly trigger: AgentInitiationTrigger;
}

export const initiationBody = ({ facts, firstName, trigger }: InitiationBodyOptions) =>
  Match.value(trigger).pipe(
    Match.when("commitment_due", () =>
      Option.map(Array.head(facts), (fact) => commitmentBody({ fact, firstName })),
    ),
    Match.when("core_fact_expiring", () =>
      Option.map(Array.head(facts), (fact) => expiringBody({ fact, firstName })),
    ),
    Match.when("work_fact_conflict", () =>
      Option.map(
        Option.all({ left: Array.get(facts, 0), right: Array.get(facts, 1) }),
        ({ left, right }) => conflictBody({ firstName, left, right }),
      ),
    ),
    Match.when("memory_clarification", () => Option.none<string>()),
    Match.when("call_note", () =>
      Option.map(Option.liftPredicate(facts, Array.isNonEmptyReadonlyArray), (notes) =>
        callNoteBody({ facts: notes, firstName }),
      ),
    ),
    Match.when("circle_private_reply", () => Option.none<string>()),
    Match.exhaustive,
  );
