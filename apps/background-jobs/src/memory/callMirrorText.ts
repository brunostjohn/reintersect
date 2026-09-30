import type { CallSummaryClaim, CallSummaryFigure } from "@reintersect/calls";
import { Array, HashSet, Option, pipe } from "effect";

const LEADING_WORD = /^\p{L}[\p{L}\p{N}'’-]*/u;

const WORD = /[\p{L}\p{N}]+/gu;

const FIRST_PERSON = "I";

const UNNAMED_PROMISER = "A guest";

export const properNounTokens = (names: ReadonlyArray<string>) =>
  pipe(
    names,
    Array.flatMap((name) => Array.fromIterable(name.matchAll(WORD))),
    Array.map(([token]) => token.toLowerCase()),
    HashSet.fromIterable,
  );

const startsWithCommonWord = (text: string, properNouns: HashSet.HashSet<string>) =>
  pipe(
    Option.fromNullable(LEADING_WORD.exec(text)?.[0]),
    Option.exists((word) => {
      const rest = word.slice(1);

      return (
        word !== FIRST_PERSON &&
        rest === rest.toLowerCase() &&
        !HashSet.has(properNouns, word.toLowerCase())
      );
    }),
  );

export const lowerLead = (text: string, properNouns: HashSet.HashSet<string>) =>
  startsWithCommonWord(text, properNouns)
    ? `${text.charAt(0).toLowerCase()}${text.slice(1)}`
    : text;

export interface PromiserLabelOptions {
  readonly company: Option.Option<string>;
  readonly person: Option.Option<string>;
}

export const promiserLabel = ({ company, person }: PromiserLabelOptions) =>
  Option.match(person, {
    onNone: () => Option.getOrElse(company, () => UNNAMED_PROMISER),
    onSome: (name) =>
      Option.match(company, { onNone: () => name, onSome: (org) => `${name} (${org})` }),
  });

export interface CounterpartPromiseTextOptions {
  readonly promiser: string;
  readonly properNouns: HashSet.HashSet<string>;
  readonly step: string;
}

export const counterpartPromiseText = ({
  promiser,
  properNouns,
  step,
}: CounterpartPromiseTextOptions) =>
  startsWithCommonWord(step, properNouns)
    ? `${promiser} will ${lowerLead(step, properNouns)}`
    : `${promiser}: ${step}`;

export interface StatementTextOptions {
  readonly properNouns: HashSet.HashSet<string>;
  readonly statement: CallSummaryClaim | CallSummaryFigure;
}

const statementBody = ({ properNouns, statement }: StatementTextOptions) =>
  statement._tag === "figure"
    ? `${lowerLead(statement.label, properNouns)} is ${statement.value}`
    : lowerLead(statement.text, properNouns);

export interface CounterpartStatementTextOptions extends StatementTextOptions {
  readonly company: string;
}

export const counterpartFactText = ({ company, ...options }: CounterpartStatementTextOptions) =>
  `${company} said ${statementBody(options)}`;

export const toldCounterpartText = ({ company, ...options }: CounterpartStatementTextOptions) =>
  `We told ${company} ${statementBody(options)}`;
