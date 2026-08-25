import { Array, Option, pipe, Schema, String } from "effect";

interface ProfileNameSource {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
}

interface UserDisplayNameSource extends ProfileNameSource {
  readonly name?: string | null;
}

export const UNKNOWN_MEMBER_NAME = "Unknown member";

const trimmedNonEmpty = (value: string | null | undefined) =>
  pipe(
    value,
    Option.fromNullable,
    Option.flatMap(Schema.decodeSync(Schema.OptionFromNonEmptyTrimmedString)),
  );

export const profileName = (source?: ProfileNameSource | null, fallback = "") => {
  const { firstName, lastName } = source ?? {};

  return pipe(
    [firstName, lastName],
    Array.filterMap(trimmedNonEmpty),
    Array.join(" "),
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrElse(() => fallback),
  );
};

export const userDisplayName = (
  source?: UserDisplayNameSource | null,
  fallback = UNKNOWN_MEMBER_NAME,
) => {
  const { name } = source ?? {};

  return pipe(
    trimmedNonEmpty(name),
    Option.getOrElse(() => profileName(source, fallback)),
  );
};
