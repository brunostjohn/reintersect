import { Array, Effect, Number, Option, pipe, Random, String } from "effect";

export const REFERRAL_CODE_MAX_USES = 3;

const INVITE_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

const GENERATED_INVITE_CODE_LENGTH = 8;

const INVITE_CODE_LENGTH_RANGE = { minimum: 4, maximum: 32 };

const OUTSIDE_INVITE_CODE_CHARACTERS = /[^A-Z0-9]/gu;

export const normalizeInviteCode = (raw: string) =>
  pipe(
    raw,
    String.toUpperCase,
    String.replace(OUTSIDE_INVITE_CODE_CHARACTERS, ""),
    Option.liftPredicate((code) => Number.between(code.length, INVITE_CODE_LENGTH_RANGE)),
  );

export const generateInviteCode = Random.nextIntBetween(0, INVITE_CODE_ALPHABET.length).pipe(
  Effect.replicateEffect(GENERATED_INVITE_CODE_LENGTH),
  Effect.map(Array.map((index) => INVITE_CODE_ALPHABET.charAt(index))),
  Effect.map(Array.join("")),
);
