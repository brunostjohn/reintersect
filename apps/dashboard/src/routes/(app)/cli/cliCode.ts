import { Option, pipe } from "effect";

const CODE_GROUP_LENGTH = 4;

export const cliUserCodeOf = (input: string) =>
  pipe(
    input.toUpperCase().replace(/[^A-Z]/gu, ""),
    Option.liftPredicate((letters) => letters.length === CODE_GROUP_LENGTH * 2),
    Option.map(
      (letters) => `${letters.slice(0, CODE_GROUP_LENGTH)}-${letters.slice(CODE_GROUP_LENGTH)}`,
    ),
  );
