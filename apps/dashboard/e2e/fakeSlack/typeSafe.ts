import {
  COMMITMENT,
  COMPLETION,
  DISAGREEMENT,
  LAUGHTER,
  normalizedText,
  PROMISE_CHANGE,
} from "@reintersect/chat-structuring/acts";
import { Array, Either, Option, Order, pipe, Record, Schema } from "effect";

export const TYPESAFE_PATH_PREFIX = "/__typesafe";

const SYSTEM_ONE_PATH = "/v1/systemone";

const YES = 0.95;

const NO = 0.05;

const CHARACTERS_PER_TOKEN = 4;

const CONDITION = /\bif\b/;

const SystemOneRequest = Schema.Struct({
  model: Schema.String,
  state: Schema.Unknown,
  questions: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
});

const Spoken = Schema.Struct({ author: Schema.String, text: Schema.String });

const AgreedState = Schema.Struct({
  proposal: Spoken,
  backing: Schema.Struct({
    messages: Schema.Array(Schema.Unknown),
    reactions: Schema.Array(Schema.Unknown),
  }),
  after: Schema.Array(
    Schema.Struct({
      author: Schema.optional(Schema.String),
      text: Schema.optional(Schema.String),
    }),
  ),
});

const PromiseLineState = Schema.Struct({
  line: Spoken,
  open_promises: Schema.optional(Schema.Array(Schema.Unknown)),
});

type JevAnswers = Either.Either<Record<string, unknown>, string>;

const noul = (yes: boolean) => ({ type: "noul", noul: yes ? YES : NO });

const lowestScore = { type: "score", score: 0, confidence: YES, legend: {}, probabilities: {} };

const readState =
  <A, I>(schema: Schema.Schema<A, I>, answer: (state: A) => Record<string, unknown>) =>
  (state: unknown): JevAnswers =>
    pipe(
      Schema.decodeUnknownOption(schema)(state),
      Option.map(answer),
      Either.fromOption(() => "The e2e Jev could not read the state for these questions"),
    );

const agreedAnswers = readState(AgreedState, ({ proposal, backing, after }) => ({
  agreed: noul(backing.messages.length + backing.reactions.length > 0),
  proposal: noul(proposal.text.trim() !== ""),
  pushback: noul(
    Array.some(
      after,
      ({ author, text }) =>
        author !== proposal.author && DISAGREEMENT.test(normalizedText(text ?? "")),
    ),
  ),
}));

const promiseKeyAnswers = readState(PromiseLineState, ({ line }) => {
  const normalized = normalizedText(line.text);

  return {
    commits: noul(COMMITMENT.test(normalized)),
    conditional: noul(CONDITION.test(normalized)),
    playful: noul(LAUGHTER.test(normalized)),
    aside: noul(false),
  };
});

const promiseGateAnswers = readState(PromiseLineState, ({ line, open_promises }) => {
  const normalized = normalizedText(line.text);

  return {
    commits: noul(COMMITMENT.test(normalized)),
    changes: noul(
      Array.isNonEmptyReadonlyArray(open_promises ?? []) && PROMISE_CHANGE.test(normalized),
    ),
    done: noul(COMPLETION.test(normalized)),
  };
});

const replyChainAnswers = (): JevAnswers =>
  Either.right({ conversation: noul(false), smallTalk: noul(true), substance: lowestScore });

const QUESTION_SETS: Readonly<Record<string, (state: unknown) => JevAnswers>> = {
  "agreed,proposal,pushback": agreedAnswers,
  "aside,commits,conditional,playful": promiseKeyAnswers,
  "changes,commits,done": promiseGateAnswers,
  "conversation,smallTalk,substance": replyChainAnswers,
};

const jsonReply = (status: number, payload: unknown) => ({
  status,
  contentType: "application/json; charset=utf-8",
  body: JSON.stringify(payload),
  delayMs: 0,
});

const refusedReply = (reason: string) => {
  process.stderr.write(`[fake Jev] ${reason}\n`);

  return jsonReply(400, { error: { message: reason } });
};

const answered = ({ model, state, questions }: typeof SystemOneRequest.Type) => {
  const names = Array.sort(Record.keys(questions), Order.string).join(",");

  return pipe(
    Record.get(QUESTION_SETS, names),
    Either.fromOption(() => `The e2e Jev has no answers for the questions [${names}]`),
    Either.flatMap((answer) => answer(state)),
    Either.match({
      onLeft: refusedReply,
      onRight: (answers) =>
        jsonReply(200, {
          model,
          answers,
          usage: {
            input_tokens: Math.ceil(JSON.stringify(state ?? null).length / CHARACTERS_PER_TOKEN),
            output_tokens: Record.size(answers),
          },
        }),
    }),
  );
};

export const fakeTypeSafeReply = (path: string, body: string) =>
  path === SYSTEM_ONE_PATH
    ? Option.match(Schema.decodeUnknownOption(Schema.parseJson(SystemOneRequest))(body), {
        onNone: () => refusedReply("The e2e Jev could not read the request"),
        onSome: answered,
      })
    : jsonReply(404, { error: { message: "not_found" } });
