import type { InstallSession } from "#app/handlerClient";
import type { InvocationRespondPayload, InvocationUpdatePayload } from "./inputTypes";
import { Function } from "effect";
import { ReintersectAppTransport, sessionAuthorization, sessionRejected } from "./auth";
import { makeAppClient, toPromiseClient } from "./core";

export const makeEffectHandlerClient = (session: InstallSession) =>
  makeAppClient({
    baseUrl: session.baseUrl,
    family: "effect",
    authorize: sessionAuthorization(session),
    rejected: sessionRejected(session),
    http: ReintersectAppTransport,
  });

export const makeHandlerClient = (session: InstallSession) =>
  toPromiseClient(
    makeAppClient({
      baseUrl: session.baseUrl,
      family: "async",
      authorize: sessionAuthorization(session),
      rejected: sessionRejected(session),
      http: ReintersectAppTransport,
    }),
    Function.identity,
  );

export const respondWithSession = (session: InstallSession, input: InvocationRespondPayload) =>
  makeEffectHandlerClient(session).invocations.respond(input);

export const updateWithSession = (session: InstallSession, input: InvocationUpdatePayload) =>
  makeEffectHandlerClient(session).invocations.update(input);
