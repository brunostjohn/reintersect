import { Effect, Option, Redacted } from "effect";
import { connectionOf, resolveCliAuth } from "./auth";
import { makeCliClient } from "./client";
import { DEPLOY_TOKEN_PREFIX } from "./constants";
import { CliEnvironment } from "./environment";
import { CliAppIdMissingError } from "./errors";

export interface DeploySessionOptions {
  readonly app: Option.Option<string>;
  readonly preview: boolean;
}

const requestedAppId = (flag: Option.Option<string>) =>
  Effect.map(CliEnvironment, (environment) => Option.orElse(flag, () => environment.appId));

const clientSession = Effect.gen(function* () {
  const auth = yield* resolveCliAuth;
  const connection = connectionOf(auth);
  const client = yield* makeCliClient(connection);

  return { auth, connection, client };
});

const isDeployToken = (apiKey: Redacted.Redacted<string>) =>
  Redacted.value(apiKey).startsWith(DEPLOY_TOKEN_PREFIX);

const resolveAppId = Effect.fn("cli.app.resolveId")(function* (flag: Option.Option<string>) {
  const requested = yield* requestedAppId(flag);

  return yield* Option.match(requested, {
    onNone: () => Effect.fail(new CliAppIdMissingError()),
    onSome: Effect.succeed,
  });
});

export const appSession = Effect.fn("cli.app.session")(function* (flag: Option.Option<string>) {
  const appId = yield* resolveAppId(flag);
  const session = yield* clientSession;

  return { appId, ...session };
});

export const deploySession = Effect.fn("cli.app.deploySession")(function* ({
  app,
  preview,
}: DeploySessionOptions) {
  const appId = yield* requestedAppId(app);

  if (Option.isNone(appId) && !preview) return yield* new CliAppIdMissingError();

  const session = yield* clientSession;

  if (Option.isNone(appId) && isDeployToken(session.auth.apiKey)) {
    return yield* new CliAppIdMissingError();
  }

  return { appId, ...session };
});
