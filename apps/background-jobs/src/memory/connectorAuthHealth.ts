import type { IntegrationAdapterError } from "@reintersect/effect/errors";
import type {
  ConnectorResourceProviderValue,
  IntegrationProviderValue,
} from "@reintersect/effect/schema";
import type { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { isIntegrationProvider } from "@reintersect/effect/schema";
import {
  clearWorkspaceRefreshFailure,
  isUnauthenticatedRejection,
  recordWorkspaceRefreshFailure,
  UNAUTHENTICATED_REFRESH_REASON,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

interface AuthFailureOptions {
  readonly label: string;
  readonly organizationId: string;
  readonly provider: IntegrationProviderValue;
}

const authFailure = ({ label, organizationId, provider }: AuthFailureOptions) =>
  recordWorkspaceRefreshFailure({
    orgId: organizationId,
    provider,
    reason: UNAUTHENTICATED_REFRESH_REASON,
  }).pipe(logAndIgnoreFailure({ label }));

export interface RecordLinearAuthFailureOptions {
  readonly error: IntegrationAdapterError;
  readonly organizationId: string;
}

export const recordLinearAuthFailure = ({
  error,
  organizationId,
}: RecordLinearAuthFailureOptions) =>
  authFailure({
    label: "memory.connectorAuthHealth.linear",
    organizationId,
    provider: "Linear",
  }).pipe(Effect.when(() => isUnauthenticatedRejection(error)));

export const recordLinearAuthRecovery = (organizationId: string) =>
  clearWorkspaceRefreshFailure({ orgId: organizationId, provider: "Linear" }).pipe(
    logAndIgnoreFailure({ label: "memory.connectorAuthHealth.linearRecovery" }),
  );

export interface RecordGithubAuthFailureOptions {
  readonly error: CodingGithubUnavailableError;
  readonly organizationId: string;
}

export const recordGithubAuthFailure = ({
  error,
  organizationId,
}: RecordGithubAuthFailureOptions) =>
  authFailure({
    label: "memory.connectorAuthHealth.github",
    organizationId,
    provider: "Github",
  }).pipe(Effect.when(() => error.rejection === "unauthorized"));

export interface RecordGithubAdapterAuthFailureOptions {
  readonly error: IntegrationAdapterError;
  readonly organizationId: string;
}

export const recordGithubAdapterAuthFailure = ({
  error,
  organizationId,
}: RecordGithubAdapterAuthFailureOptions) =>
  authFailure({
    label: "memory.connectorAuthHealth.githubAdapter",
    organizationId,
    provider: "Github",
  }).pipe(Effect.when(() => isUnauthenticatedRejection(error)));

export interface RecordConnectorAuthFailureOptions {
  readonly organizationId: string;
  readonly provider: ConnectorResourceProviderValue;
}

export const recordConnectorAuthFailure = ({
  organizationId,
  provider,
}: RecordConnectorAuthFailureOptions) =>
  Option.match(Option.liftPredicate(provider, isIntegrationProvider), {
    onNone: () => Effect.void,
    onSome: (integration) =>
      authFailure({
        label: "memory.connectorAuthHealth.connector",
        organizationId,
        provider: integration,
      }),
  });
