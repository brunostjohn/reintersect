import type { InstallSession } from "#app/handlerClient";
import type { AuthHeaders, Authorize, AuthTarget } from "./types";
import { FetchHttpClient, HttpClient } from "@effect/platform";
import { Context, Effect, Option, Redacted } from "effect";
import { installHeaders, installTokenRejected } from "#app/installSession";

export class ReintersectAppTransport extends Context.Reference<ReintersectAppTransport>()(
  "@reintersect/sdk/ReintersectAppTransport",
  {
    defaultValue: () =>
      Effect.runSync(HttpClient.HttpClient.pipe(Effect.provide(FetchHttpClient.layer))),
  },
) {}

const bearer = (token: Redacted.Redacted<string>): AuthHeaders => ({
  authorization: `Bearer ${Redacted.value(token)}`,
});

export const tokenAuthorization =
  (token: Redacted.Redacted<string>): Authorize =>
  () =>
    Effect.succeed(bearer(token));

const interactionFor = (session: InstallSession, target: AuthTarget) =>
  Option.filter(
    Option.fromNullable(session.interaction),
    ({ blockId }) => blockId === target.blockId,
  );

export const sessionAuthorization =
  (session: InstallSession): Authorize =>
  (target) =>
    Option.match(interactionFor(session, target), {
      onSome: ({ token }) => Effect.succeed(bearer(token)),
      onNone: () => installHeaders(session),
    });

export const sessionRejected = (session: InstallSession) => (target: AuthTarget) =>
  Option.match(interactionFor(session, target), {
    onSome: () => Effect.void,
    onNone: () => installTokenRejected(session),
  });
