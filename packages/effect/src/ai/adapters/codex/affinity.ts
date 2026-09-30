import { Array, Clock, Effect, HashMap, Option } from "effect";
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
  readonly accountRowId: string;
}

export interface CodexAffinityAbsorbOptions {
  readonly response: Response;
  readonly responses: boolean;
  readonly accountRowId: string;
}

export interface CodexAffinity {
  readonly withHeaders: (options: CodexAffinityHeadersOptions) => Promise<Headers>;
  readonly absorb: (options: CodexAffinityAbsorbOptions) => Promise<void>;
}

export interface CreateCodexAffinityOptions {
  readonly cookies?: (accountRowId: string) => CodexCookieJar;
  readonly run?: <A>(effect: Effect.Effect<A>) => Promise<A>;
}

interface AffinityState {
  turns: HashMap.HashMap<string, string>;
  jars: HashMap.HashMap<string, CodexCookieJar>;
}

const cookieHeader = (cookies: ReadonlyArray<StoredCookie>) =>
  Array.map(cookies, ({ name, value }) => `${name}=${value}`).join("; ");

const parseSetCookies = (response: Response) =>
  Effect.map(Clock.currentTimeMillis, (now) =>
    Array.filterMap(response.headers.getSetCookie(), (header) => parseSetCookie(header, now)),
  );

export const createCodexAffinity = ({
  cookies = memoryCookieJar,
  run = Effect.runPromise,
}: CreateCodexAffinityOptions = {}): CodexAffinity => {
  const state: AffinityState = { turns: HashMap.empty(), jars: HashMap.empty() };

  const jarFor = (accountRowId: string) =>
    Option.getOrElse(HashMap.get(state.jars, accountRowId), () => {
      const jar = cookies(accountRowId);

      state.jars = HashMap.set(state.jars, accountRowId, jar);

      return jar;
    });

  return {
    withHeaders: async ({ headers, responses, accountRowId }) => {
      const outgoing = new Headers(headers);
      const stored = outgoing.has("cookie") ? [] : await run(jarFor(accountRowId).read);
      const turnState = HashMap.get(state.turns, accountRowId);

      if (stored.length > 0) outgoing.set("cookie", cookieHeader(stored));
      if (responses && Option.isSome(turnState)) outgoing.set(TURN_STATE_HEADER, turnState.value);

      return outgoing;
    },
    absorb: async ({ response, responses, accountRowId }) => {
      const turnState = Option.fromNullable(response.headers.get(TURN_STATE_HEADER));

      if (responses && Option.isSome(turnState) && !HashMap.has(state.turns, accountRowId)) {
        state.turns = HashMap.set(state.turns, accountRowId, turnState.value);
      }

      const parsed = await run(parseSetCookies(response));

      if (parsed.length > 0) await run(jarFor(accountRowId).store(parsed));
    },
  };
};
