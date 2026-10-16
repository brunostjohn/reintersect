import { randomBytes, randomInt } from "node:crypto";
import { Array, Effect, Option, pipe } from "effect";
import {
  CLI_DEVICE_CODE_BYTES,
  CLI_USER_CODE_ALPHABET,
  CLI_USER_CODE_GROUP_LENGTH,
} from "./constants";

const USER_CODE_LENGTH = CLI_USER_CODE_GROUP_LENGTH * 2;

export const generateCliDeviceCode = Effect.sync(() =>
  randomBytes(CLI_DEVICE_CODE_BYTES).toString("base64url"),
);

const formatUserCode = (letters: string) =>
  `${letters.slice(0, CLI_USER_CODE_GROUP_LENGTH)}-${letters.slice(CLI_USER_CODE_GROUP_LENGTH)}`;

export const generateCliUserCode = Effect.sync(() =>
  formatUserCode(
    Array.makeBy(
      USER_CODE_LENGTH,
      () => CLI_USER_CODE_ALPHABET[randomInt(CLI_USER_CODE_ALPHABET.length)],
    ).join(""),
  ),
);

export const normalizeCliUserCode = (input: string) =>
  pipe(
    input.toUpperCase().replace(/[^A-Z]/gu, ""),
    Option.liftPredicate(
      (letters) =>
        letters.length === USER_CODE_LENGTH &&
        Array.every(letters.split(""), (letter) => CLI_USER_CODE_ALPHABET.includes(letter)),
    ),
    Option.map(formatUserCode),
  );
