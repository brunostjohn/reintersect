import { Option, pipe } from "effect";

export interface AuthorizationGrant {
  readonly code: Option.Option<string>;
  readonly state: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const EMPTY_GRANT: AuthorizationGrant = {
  code: Option.none(),
  state: Option.none(),
  error: Option.none(),
};

const URL_LIKE = /^[a-z][a-z0-9+.-]*:\/\//i;

const nonEmpty = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map((raw) => raw.trim()),
    Option.filter((trimmed) => trimmed.length > 0),
  );

const fromParams = (params: URLSearchParams): AuthorizationGrant => ({
  code: nonEmpty(params.get("code")),
  state: nonEmpty(params.get("state")),
  error: nonEmpty(params.get("error")),
});

const merge = (primary: AuthorizationGrant, fallback: AuthorizationGrant): AuthorizationGrant => ({
  code: Option.orElse(primary.code, () => fallback.code),
  state: Option.orElse(primary.state, () => fallback.state),
  error: Option.orElse(primary.error, () => fallback.error),
});

const carriesAnything = (grant: AuthorizationGrant) =>
  Option.isSome(grant.code) || Option.isSome(grant.state) || Option.isSome(grant.error);

const fromUrl = (raw: string) =>
  Option.map(Option.liftThrowable((value: string) => new URL(value))(raw), (url) =>
    merge(fromParams(url.searchParams), fromParams(new URLSearchParams(url.hash.slice(1)))),
  );

const fromParamString = (raw: string) =>
  pipe(
    fromParams(new URLSearchParams(raw.replace(/^[?#]/, ""))),
    Option.liftPredicate(carriesAnything),
  );

const fromHashPair = (raw: string) =>
  pipe(
    Option.liftPredicate((value: string) => value.includes("#"))(raw),
    Option.map((value) => {
      const separator = value.indexOf("#");

      return {
        code: nonEmpty(value.slice(0, separator)),
        state: nonEmpty(value.slice(separator + 1)),
        error: Option.none<string>(),
      } satisfies AuthorizationGrant;
    }),
    Option.filter(carriesAnything),
  );

export const parseAuthorizationGrant = (raw: string): AuthorizationGrant => {
  const trimmed = raw.trim();

  if (trimmed.length === 0) return EMPTY_GRANT;

  if (URL_LIKE.test(trimmed)) {
    return pipe(
      fromUrl(trimmed),
      Option.filter(carriesAnything),
      Option.getOrElse(() => EMPTY_GRANT),
    );
  }

  return pipe(
    trimmed.includes("=") ? fromParamString(trimmed) : Option.none<AuthorizationGrant>(),
    Option.orElse(() => fromHashPair(trimmed)),
    Option.getOrElse(() => ({ ...EMPTY_GRANT, code: nonEmpty(trimmed) })),
  );
};
