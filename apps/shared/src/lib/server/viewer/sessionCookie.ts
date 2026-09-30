import { Array, Config, Effect, Match, Option, pipe } from "effect";

const SECURE_COOKIE_PREFIX = "__Secure-";

const SESSION_TOKEN_COOKIE = "session_token";

export const authCookiePrefixFor = (deploymentEnvironment: string) =>
  Match.value(deploymentEnvironment).pipe(
    Match.when("", () => "reintersect-localdev"),
    Match.when("production", () => "reintersect"),
    Match.orElse(() => "reintersect-staging"),
  );

const sessionCookieName = Config.string("APP_DEPLOYMENT_ENV").pipe(
  Config.withDefault(""),
  Config.map((environment) => `${authCookiePrefixFor(environment)}.${SESSION_TOKEN_COOKIE}`),
);

const entryName = (entry: string) => entry.slice(0, entry.indexOf("=")).trim();

const entryValue = (entry: string) => entry.slice(entry.indexOf("=") + 1).trim();

const withoutSecurePrefix = (name: string) =>
  name.startsWith(SECURE_COOKIE_PREFIX) ? name.slice(SECURE_COOKIE_PREFIX.length) : name;

export interface SessionCookieHeaderOptions {
  readonly cookieHeader: string | null;
  readonly name: string;
}

export const sessionCookieHeader = ({ cookieHeader, name }: SessionCookieHeaderOptions) =>
  pipe(
    Option.fromNullable(cookieHeader),
    Option.map((header) =>
      Array.filter(
        Array.map(header.split(";"), (entry) => entry.trim()),
        (entry) =>
          entry.includes("=") &&
          entryValue(entry) !== "" &&
          withoutSecurePrefix(entryName(entry)) === name,
      ),
    ),
    Option.filter((entries) => Array.isNonEmptyReadonlyArray(entries)),
    Option.map(Array.join("; ")),
  );

export const viewerSessionCookie = (cookieHeader: string | null) =>
  Effect.map(Effect.orDie(sessionCookieName), (name) =>
    sessionCookieHeader({ cookieHeader, name }),
  );
