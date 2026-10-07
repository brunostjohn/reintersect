import type { FetchHandler } from "@emulators/core";
import type { SlackEvent } from "#schema/slackEvents";
import type {
  EmulatedSlackResponse,
  SlackEmulatorAuthorizeOptions,
  SlackEmulatorPerson,
  SlackEventHandler,
} from "#testFixtures/slackEmulator/types";
import { HttpServerRequest } from "@effect/platform";
import { createServer } from "@emulators/core";
import { getSlackStore, seedFromConfig, slackPlugin } from "@emulators/slack";
import { Array, ConfigProvider, Deferred, Effect, Option, Record, Ref, Runtime } from "effect";
import { makeSlackActions } from "#testFixtures/slackEmulator/actions";
import { makeSlackOpenId } from "#testFixtures/slackEmulator/openId";
import { makeEventReceiver } from "#testFixtures/slackEmulator/receiver";
import {
  addSlackEmulatorRoutes,
  SLACK_EMULATOR_RESPONSE_PATH,
} from "#testFixtures/slackEmulator/routes";
import {
  SLACK_EMULATOR_CHANNELS,
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_IMPORT_APP,
  SLACK_EMULATOR_PEOPLE,
  SLACK_EMULATOR_SEED,
  SLACK_EMULATOR_SIGNING_SECRET,
  slackEmulatorPersonToken,
} from "#testFixtures/slackEmulator/seed";
import { listen } from "#testFixtures/slackEmulator/server";
import { makeSlackState } from "#testFixtures/slackEmulator/state";

const lookup = <A>(label: string, found: A | undefined) =>
  Option.getOrThrowWith(Option.fromNullable(found), () => new Error(`${label} was not seeded`));

export class SlackEmulator extends Effect.Service<SlackEmulator>()(
  "@reintersect/effect/testFixtures/SlackEmulator",
  {
    scoped: Effect.gen(function* () {
      const handler = yield* Deferred.make<FetchHandler>();
      const responses = yield* Ref.make<ReadonlyArray<EmulatedSlackResponse>>([]);

      const runPromise = Runtime.runPromise(yield* Effect.runtime<never>());
      const url = yield* listen((request) =>
        runPromise(Deferred.await(handler)).then((handle) => handle(request)),
      );
      const { app, store, webhooks, tokenMap } = createServer(slackPlugin, { baseUrl: url });

      slackPlugin.seed?.(store, url);
      seedFromConfig(store, url, SLACK_EMULATOR_SEED);

      const slack = getSlackStore(store);

      addSlackEmulatorRoutes({ app, slack, tokenMap, responses });

      const openId = makeSlackOpenId({ app, slack });

      yield* Deferred.succeed(handler, app.fetch);

      const receiver = yield* makeEventReceiver;

      webhooks.register({ url: receiver.url, events: ["*"], active: true, owner: "slack" });

      const people = Record.map(
        SLACK_EMULATOR_PEOPLE,
        (person, name) =>
          ({
            ...person,
            name,
            id: lookup(`Slack person ${name}`, slack.users.findOneBy("name", name)).user_id,
            token: slackEmulatorPersonToken(name),
          }) satisfies SlackEmulatorPerson,
      );
      const channels = Record.map(
        SLACK_EMULATOR_CHANNELS,
        (_, name) =>
          lookup(`Slack channel ${name}`, slack.channels.findOneBy("name", name)).channel_id,
      );

      const authorize = Effect.fn("slackEmulator.authorize")(function* ({
        authorizeUrl,
        person,
      }: SlackEmulatorAuthorizeOptions) {
        const params = new URL(authorizeUrl).searchParams;

        yield* Effect.promise(() => app.request(authorizeUrl)).pipe(
          Effect.filterOrDieMessage(
            ({ status }) => status === 200,
            "The Slack consent page refused the authorize URL",
          ),
        );

        const consent = new URLSearchParams({
          user_id: people[person].id,
          redirect_uri: params.get("redirect_uri") ?? "",
          scope: params.get("scope") ?? "",
          user_scope: params.get("user_scope") ?? "",
          state: params.get("state") ?? "",
          client_id: params.get("client_id") ?? "",
        });
        const redirect = yield* Effect.promise(() =>
          app.request("/oauth/v2/authorize/callback", {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: consent.toString(),
          }),
        );
        const location = new URL(redirect.headers.get("location") ?? "");

        return {
          code: location.searchParams.get("code") ?? "",
          state: location.searchParams.get("state") ?? "",
          redirectUri: `${location.origin}${location.pathname}`,
        };
      });

      const handleEvents = <A, E, R>(handle: SlackEventHandler<A, E, R>) =>
        Effect.flatMap(Effect.runtime<R>(), (runtime) =>
          Ref.set(
            receiver.relay,
            Option.some((request: Request) =>
              Runtime.runPromiseExit(runtime)(handle(HttpServerRequest.fromWeb(request))),
            ),
          ),
        );

      return {
        url,
        people,
        channels,
        config: ConfigProvider.fromMap(
          new Map([
            ["SLACK_API_BASE_URL", url],
            ["SLACK_CONNECT_CLIENT_ID", SLACK_EMULATOR_CONNECT_APP.clientId],
            ["SLACK_CONNECT_CLIENT_SECRET", SLACK_EMULATOR_CONNECT_APP.clientSecret],
            ["SLACK_IMPORT_CLIENT_ID", SLACK_EMULATOR_IMPORT_APP.clientId],
            ["SLACK_IMPORT_CLIENT_SECRET", SLACK_EMULATOR_IMPORT_APP.clientSecret],
            ["SLACK_CONNECT_SIGNING_SECRET", SLACK_EMULATOR_SIGNING_SECRET],
          ]),
        ),
        authorize,
        signIn: ({ authorizeUrl, person }: SlackEmulatorAuthorizeOptions) =>
          openId.signIn({ authorizeUrl, userId: people[person].id }),
        responseUrl: (id: string) => `${url}${SLACK_EMULATOR_RESPONSE_PATH}/${id}`,
        responses: Ref.get(responses),
        events: Ref.get(receiver.events),
        lastEvent: (matches: (event: SlackEvent) => boolean) =>
          Effect.flatMap(Ref.get(receiver.events), (received) =>
            Array.findLast(received, ({ callback }) =>
              Option.exists(callback, ({ event }) => matches(event)),
            ).pipe(Effect.orDieWith(() => new Error("The Slack emulator sent no matching event"))),
          ),
        redeliver: receiver.redeliver,
        handleEvents,
        ...makeSlackActions({ app, slack }),
        ...makeSlackState(slack, tokenMap),
      };
    }),
  },
) {}
