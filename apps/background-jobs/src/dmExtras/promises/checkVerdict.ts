import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { PromiseCheckAnswer, PromiseCheckPromptInput } from "./checkPrompt.ts";
import { PromiseCheckOutputSchema } from "@reintersect/chat-structuring/contract";
import { Array, Match, Option, Record, Schema } from "effect";
import { resolveDue } from "./due.ts";
import { madeTo, mayChangePromise, mayReleasePromise } from "./problems.ts";

export interface PromiseCheckCutoffs {
  readonly moved: number;
  readonly closed: number;
  readonly done: number;
  readonly notPromise: number;
}

export interface IgnoredPromiseCheck {
  readonly verdict: "moved" | "closed" | "done" | "not_a_promise";
  readonly confidence: number;
}

export type PromiseCheckParty = "owner" | "counterpart";

export type PromiseCheckVerdict =
  | { readonly _tag: "Stands"; readonly ignored: Option.Option<IgnoredPromiseCheck> }
  | {
      readonly _tag: "Moved";
      readonly messageId: string;
      readonly authorId: string;
      readonly text: string;
      readonly dueAt: Option.Option<Date>;
      readonly confidence: number;
    }
  | {
      readonly _tag: "Closed";
      readonly by: PromiseCheckParty;
      readonly messageId: string;
      readonly authorId: string;
      readonly confidence: number;
    }
  | {
      readonly _tag: "Done";
      readonly by: PromiseCheckParty;
      readonly messageId: string;
      readonly authorId: string;
      readonly confidence: number;
    }
  | {
      readonly _tag: "NotPromise";
      readonly kind: "joke" | "conditional" | "noise";
      readonly messageId: Option.Option<string>;
      readonly confidence: number;
    };

export type PromiseCheckEffect = "notice" | "redated" | "closed" | "done" | "dropped";

const isValidAnswer = Schema.is(PromiseCheckOutputSchema);

const citedLine = (input: PromiseCheckPromptInput, answer: PromiseCheckAnswer) =>
  Option.flatMap(Option.fromNullable(answer.evidenceMessageId), (messageId) =>
    Array.findFirst(input.messages, (message) => message.id === messageId),
  );

const saidAfterPromise = ({ promise }: PromiseCheckPromptInput, message: ChatMessage) =>
  message.id !== promise.messageId && Date.parse(message.createdAt) > Date.parse(promise.saidAt);

const partyOf = (
  input: PromiseCheckPromptInput,
  message: ChatMessage,
): Option.Option<PromiseCheckParty> => {
  const { ownerId } = input.promise;

  return Option.orElse(
    Option.liftPredicate("owner" as const, () => mayChangePromise(ownerId, message)),
    () =>
      Option.liftPredicate("counterpart" as const, () =>
        mayReleasePromise({ ownerId, counterpartIds: madeTo(input, input.promise) }, message),
      ),
  );
};

const movedDue = (
  input: PromiseCheckPromptInput,
  answer: PromiseCheckAnswer,
  message: ChatMessage,
) =>
  Option.map(Option.fromNullable(answer.due), (due) =>
    resolveDue({
      due,
      timeZone: Option.getOrNull(Record.get(input.timeZones, input.promise.ownerId)),
      messageAtMs: Date.parse(message.createdAt),
    }),
  );

const citedProblems = (
  input: PromiseCheckPromptInput,
  answer: PromiseCheckAnswer,
  message: ChatMessage,
) =>
  Match.value(answer.verdict).pipe(
    Match.when("moved", () => [
      Option.liftPredicate(
        `Only the owner can move the promise: evidenceMessageId ${message.id} must be a message by the owner`,
        () => !mayChangePromise(input.promise.ownerId, message),
      ),
      Option.liftPredicate(
        "due must be after the cited message and within a year of it",
        () =>
          isValidAnswer(answer) &&
          Option.exists(movedDue(input, answer, message), (resolved) => Option.isNone(resolved)),
      ),
    ]),
    Match.whenOr("closed", "done", (verdict) => [
      Option.liftPredicate(
        `evidenceMessageId ${message.id} for ${verdict} must be a message by the owner or by a person the promise was made to`,
        () => Option.isNone(partyOf(input, message)),
      ),
    ]),
    Match.orElse(() => []),
  );

export const promiseCheckProblems =
  (input: PromiseCheckPromptInput) =>
  (answer: PromiseCheckAnswer): ReadonlyArray<string> => {
    const cited = citedLine(input, answer);
    const citesLaterLine =
      answer.verdict === "moved" || answer.verdict === "closed" || answer.verdict === "done";

    return Array.getSomes([
      Option.liftPredicate(
        "The answer breaks the shape: moved, closed and done cite evidenceMessageId and stands cites none; text and due are only for moved, and moved needs text; kind is only for not_a_promise, and required there; confidence is between 0 and 1",
        () => !isValidAnswer(answer),
      ),
      Option.liftPredicate(
        `evidenceMessageId ${answer.evidenceMessageId} isn't one of the messages`,
        () => answer.evidenceMessageId !== null && Option.isNone(cited),
      ),
      Option.flatMap(cited, (message) =>
        Option.liftPredicate(
          `evidenceMessageId ${message.id} must be a message said after the promise's own line`,
          () => citesLaterLine && !saidAfterPromise(input, message),
        ),
      ),
      ...Option.match(cited, {
        onNone: () => [],
        onSome: (message) => citedProblems(input, answer, message),
      }),
      Option.liftPredicate(
        "Its owner already re-dated or reworded this promise, so it is a real one: not_a_promise isn't allowed",
        () => answer.verdict === "not_a_promise" && input.promise.changed,
      ),
    ]);
  };

export interface SettlePromiseCheckOptions {
  readonly input: PromiseCheckPromptInput;
  readonly answer: PromiseCheckAnswer;
  readonly cutoffs: PromiseCheckCutoffs;
}

const STANDS: PromiseCheckVerdict = { _tag: "Stands", ignored: Option.none() };

const laterLine = (input: PromiseCheckPromptInput, answer: PromiseCheckAnswer) =>
  Option.filter(citedLine(input, answer), (message) => saidAfterPromise(input, message));

const movedVerdict = ({ input, answer }: SettlePromiseCheckOptions) =>
  Option.flatMap(
    Option.filter(laterLine(input, answer), (message) =>
      mayChangePromise(input.promise.ownerId, message),
    ),
    (message) =>
      Option.map(
        Option.all({
          text: Option.filter(
            Option.map(Option.fromNullable(answer.text), (text) => text.trim()),
            (text) => text !== "",
          ),
          dueAt: Option.match(movedDue(input, answer, message), {
            onNone: () => Option.some(Option.none<Date>()),
            onSome: (resolved) => Option.map(resolved, (dueAt) => Option.some(dueAt)),
          }),
        }),
        ({ text, dueAt }): PromiseCheckVerdict => ({
          _tag: "Moved",
          messageId: message.id,
          authorId: message.authorId,
          text,
          dueAt,
          confidence: answer.confidence,
        }),
      ),
  );

const endedVerdict = ({ input, answer }: SettlePromiseCheckOptions, tag: "Closed" | "Done") =>
  Option.flatMap(laterLine(input, answer), (message) =>
    Option.map(partyOf(input, message), (by): PromiseCheckVerdict => {
      const ended = {
        by,
        messageId: message.id,
        authorId: message.authorId,
        confidence: answer.confidence,
      };

      return tag === "Closed" ? { _tag: "Closed", ...ended } : { _tag: "Done", ...ended };
    }),
  );

const notPromiseVerdict = ({ input, answer }: SettlePromiseCheckOptions) =>
  Option.map(
    Option.filter(Option.fromNullable(answer.kind), () => !input.promise.changed),
    (kind): PromiseCheckVerdict => ({
      _tag: "NotPromise",
      kind,
      messageId: Option.map(citedLine(input, answer), ({ id }) => id),
      confidence: answer.confidence,
    }),
  );

export const settlePromiseCheck = (options: SettlePromiseCheckOptions): PromiseCheckVerdict => {
  const { cutoffs } = options;
  const { verdict, confidence } = options.answer;

  if (verdict === "stands") return STANDS;

  const cutoff = Match.value(verdict).pipe(
    Match.when("moved", () => cutoffs.moved),
    Match.when("closed", () => cutoffs.closed),
    Match.when("done", () => cutoffs.done),
    Match.when("not_a_promise", () => cutoffs.notPromise),
    Match.exhaustive,
  );

  if (confidence < cutoff) {
    return { _tag: "Stands", ignored: Option.some({ verdict, confidence }) };
  }

  return Option.getOrElse(
    Match.value(verdict).pipe(
      Match.when("moved", () => movedVerdict(options)),
      Match.when("closed", () => endedVerdict(options, "Closed")),
      Match.when("done", () => endedVerdict(options, "Done")),
      Match.when("not_a_promise", () => notPromiseVerdict(options)),
      Match.exhaustive,
    ),
    () => STANDS,
  );
};

export const promiseCheckEffect = (
  input: PromiseCheckPromptInput,
  verdict: PromiseCheckVerdict,
): PromiseCheckEffect =>
  Match.value(verdict).pipe(
    Match.tag("Stands", () => "notice" as const),
    Match.tag("Moved", () => "redated" as const),
    Match.tag("Done", () => "done" as const),
    Match.tag("NotPromise", () => "dropped" as const),
    Match.tag("Closed", ({ by }) =>
      by === "owner" || madeTo(input, input.promise).length === 1
        ? ("closed" as const)
        : ("notice" as const),
    ),
    Match.exhaustive,
  );
