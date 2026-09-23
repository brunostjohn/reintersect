import { Array, Clock, Effect, Option } from "effect";
import {
  type CodexCookieJar,
  memoryCookieJar,
  parseSetCookie,
  type StoredCookie,
} from "#ai/adapters/codex/cookies";

export const TURN_STATE_HEADER = "x-codex-turn-state";

export interface CodexAffinityHeadersOptions {
  readonly headers: Headers;
  readonly responses: boolean;
}

export interface CodexAffinityAbsorbOptions {
  readonly response: Response;
  readonly responses: boolean;
}

export interface CodexAffinity {
  readonly withHeaders: (options: CodexAffinityHeadersOptions) => Promise<Headers>;
  readonly absorb: (options: CodexAffinityAbsorbOptions) => Promise<void>;
}

export interface CreateCodexAffinityOptions {
  readonly cookies?: CodexCookieJar;
  readonly run?: <A>(effect: Effect.Effect<A>) => Promise<A>;
}

const cookieHeader = (cookies: ReadonlyArray<StoredCookie>) =>
  Array.map(cookies, ({ name, value }) => `${name}=${value}`).join("; ");

const parseSetCookies = (response: Response) =>
  Effect.map(Clock.currentTimeMillis, (now) =>
    Array.filterMap(response.headers.getSetCookie(), (header) => parseSetCookie(header, now)),
  );

export const createCodexAffinity = ({
  cookies = memoryCookieJar(),
  run = Effect.runPromise,
}: CreateCodexAffinityOptions = {}): CodexAffinity => {
  const turn = { state: Option.none<string>() };

  return {
    withHeaders: async ({ headers, responses }) => {
      const outgoing = new Headers(headers);
      const stored = outgoing.has("cookie") ? [] : await run(cookies.read);

      if (stored.length > 0) outgoing.set("cookie", cookieHeader(stored));

      if (responses && Option.isSome(turn.state)) {
        outgoing.set(TURN_STATE_HEADER, turn.state.value);
      }

      return outgoing;
    },
    absorb: async ({ response, responses }) => {
      if (responses && Option.isNone(turn.state)) {
        turn.state = Option.fromNullable(response.headers.get(TURN_STATE_HEADER));
      }

      const parsed = await run(parseSetCookies(response));

      if (parsed.length > 0) await run(cookies.store(parsed));
    },
  };
};
