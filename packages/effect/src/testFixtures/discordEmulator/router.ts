import type {
  DiscordEmulatorFault,
  DiscordEmulatorReply,
  DiscordEmulatorRoute,
  DiscordEmulatorState,
  DiscordEmulatorStep,
  EmulatedDiscordRequest,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Option, pipe, Record } from "effect";
import { APPLICATION_ROUTES } from "#testFixtures/discordEmulator/applicationRoutes";
import { GUILD_ROUTES } from "#testFixtures/discordEmulator/guildRoutes";
import { MESSAGE_ROUTES } from "#testFixtures/discordEmulator/messageRoutes";
import { REACTION_ROUTES } from "#testFixtures/discordEmulator/reactionRoutes";
import { DISCORD_EMULATOR_FAILURES } from "#testFixtures/discordEmulator/replies";
import { transition } from "#testFixtures/discordEmulator/state";
import { THREAD_ROUTES } from "#testFixtures/discordEmulator/threadRoutes";
import { WEBHOOK_ROUTES } from "#testFixtures/discordEmulator/webhookRoutes";

const PARAMETER_PREFIX = ":";

const ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  ...GUILD_ROUTES,
  ...REACTION_ROUTES,
  ...THREAD_ROUTES,
  ...MESSAGE_ROUTES,
  ...APPLICATION_ROUTES,
  ...WEBHOOK_ROUTES,
];

const segmentsOf = (path: string) => Array.filter(path.split("/"), (segment) => segment !== "");

const bind = (
  expected: string,
  actual: string,
): Option.Option<ReadonlyArray<readonly [string, string]>> => {
  if (expected.startsWith(PARAMETER_PREFIX)) {
    return Option.some([[expected.slice(PARAMETER_PREFIX.length), actual]]);
  }

  return expected === actual ? Option.some([]) : Option.none();
};

const paramsFor = ({ method, path }: DiscordEmulatorRoute, request: EmulatedDiscordRequest) => {
  const expected = segmentsOf(path);
  const actual = Array.map(segmentsOf(request.path), decodeURIComponent);

  if (method !== request.method || expected.length !== actual.length) return Option.none();

  return Option.map(Option.all(Array.zipWith(expected, actual, bind)), (bound) =>
    Record.fromEntries(Array.flatten(bound)),
  );
};

const faultReply = ({ status, code = 0, retryAfterSeconds }: DiscordEmulatorFault) =>
  Option.match(Option.fromNullable(retryAfterSeconds), {
    onNone: (): DiscordEmulatorReply => ({
      status,
      body: { message: "The Discord emulator injected this failure", code },
    }),
    onSome: (seconds): DiscordEmulatorReply => ({
      status,
      body: { message: "You are being rate limited.", retry_after: seconds, global: false },
      headers: { "retry-after": String(seconds), "x-ratelimit-scope": "user" },
    }),
  });

const matchesFault = ({ method, path }: DiscordEmulatorFault, request: EmulatedDiscordRequest) =>
  (method === undefined || method === request.method) &&
  (path === undefined || path.test(request.path));

const takeFault = (state: DiscordEmulatorState, request: EmulatedDiscordRequest) =>
  Option.map(
    Array.findFirst(state.faults, (fault) => matchesFault(fault, request)),
    (fault) => {
      const remaining = (fault.times ?? 1) - 1;
      const faults = Array.flatMap(state.faults, (candidate) => {
        if (candidate !== fault) return [candidate];

        return remaining > 0 ? [{ ...fault, times: remaining }] : [];
      });

      return transition({ ...state, faults }, faultReply(fault));
    },
  );

const dispatchRoute = (state: DiscordEmulatorState, request: EmulatedDiscordRequest) =>
  pipe(
    Array.findFirst(ROUTES, (route) =>
      Option.map(paramsFor(route, request), (params) => route.handle({ state, request, params })),
    ),
    Option.match({
      onNone: () => transition(state, DISCORD_EMULATOR_FAILURES.notFound),
      onSome: (outcome) => Either.getOrElse(outcome, (refusal) => transition(state, refusal)),
    }),
  );

export const routeRequest =
  (request: EmulatedDiscordRequest): DiscordEmulatorStep<DiscordEmulatorReply> =>
  (state) => {
    const recorded = { ...state, requests: Array.append(state.requests, request) };

    return Option.getOrElse(takeFault(recorded, request), () => dispatchRoute(recorded, request));
  };
