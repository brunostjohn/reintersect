import type { ChoiceInput } from "#app/actionTypes";
import type { Session, StoredBlock, Vote } from "./state";
import { Array, Effect, Option, pipe, Record, Ref, Schema } from "effect";
import { ReintersectTestInputInvalidError } from "./errors";
import { findNodes } from "./tree";

export interface VoteOptions {
  readonly input: string;
  readonly value: string | ReadonlyArray<string>;
}

const OnChangeSchema = Schema.Struct({
  input: Schema.String,
  onChange: Schema.Struct({ ref: Schema.String }),
});

const votesOf = (session: Session, stored: StoredBlock) =>
  Effect.map(
    Ref.get(session.state.votes),
    Array.filter((vote) => vote.blockId === stored.id),
  );

const countsOf = (votes: ReadonlyArray<Vote>, name: string, input: ChoiceInput<string>) =>
  pipe(
    input.options,
    Array.map((value) => {
      const count = Array.length(
        Array.filter(votes, (vote) => vote.input === name && vote.values.includes(value)),
      );

      return [value, count] as const;
    }),
    Record.fromEntries,
  );

export const talliesOf = (session: Session, stored: StoredBlock) =>
  Effect.map(votesOf(session, stored), (votes) =>
    Record.map(stored.def["~spec"].inputs, (input, name) => countsOf(votes, name, input)),
  );

export const wireTallies = (session: Session, stored: StoredBlock) =>
  Effect.map(
    talliesOf(session, stored),
    Record.mapKeys((name) => `i:${name}`),
  );

const invalidInput = (input: string, message: string) =>
  new ReintersectTestInputInvalidError({ message, input });

const inputOf = (stored: StoredBlock, name: string) =>
  Option.match(Option.fromNullable(stored.def["~spec"].inputs[name]), {
    onNone: () =>
      Effect.fail(invalidInput(name, `Block "${stored.def.type}" has no input named "${name}".`)),
    onSome: Effect.succeed,
  });

export const votersOf = Effect.fn("ReintersectTest.voters")(function* (
  session: Session,
  stored: StoredBlock,
  options: { readonly input: string; readonly value: string },
) {
  const input = yield* inputOf(stored, options.input);
  const votes = yield* votesOf(session, stored);

  if (input.anonymous) return [];
  return pipe(
    votes,
    Array.filter((vote) => vote.input === options.input && vote.values.includes(options.value)),
    Array.map((vote) => vote.memberId),
  );
});

export const recordVote = Effect.fn("ReintersectTest.vote")(function* (
  session: Session,
  stored: StoredBlock,
  options: VoteOptions,
) {
  const input = yield* inputOf(stored, options.input);
  const values = Array.ensure(options.value);
  const unknown = Array.filter(values, (value) => !input.options.includes(value));

  if (Array.isNonEmptyReadonlyArray(unknown)) {
    return yield* invalidInput(
      options.input,
      `"${unknown.join(", ")}" is not a choice of ${options.input}.`,
    );
  }
  if (!input.multiple && values.length > 1) {
    return yield* invalidInput(options.input, `${options.input} takes one choice at a time.`);
  }

  const { memberId } = session.actor;
  yield* Ref.update(session.state.votes, (votes) => [
    ...Array.filter(
      votes,
      (vote) =>
        !(vote.blockId === stored.id && vote.input === options.input && vote.memberId === memberId),
    ),
    ...(Array.isEmptyReadonlyArray(values)
      ? []
      : [{ blockId: stored.id, input: options.input, memberId, values }]),
  ]);
});

export const onChangeOf = (stored: StoredBlock, input: string) =>
  pipe(
    stored.tree === undefined ? [] : findNodes(stored.tree, "uiChoiceGroup"),
    Array.findFirst((node) =>
      Option.filter(
        Schema.decodeUnknownOption(OnChangeSchema)(node.attrs ?? {}),
        (attrs) => attrs.input === `i:${input}`,
      ),
    ),
    Option.flatMap(({ onChange }) => Option.fromNullable(stored.actions[onChange.ref])),
  );
