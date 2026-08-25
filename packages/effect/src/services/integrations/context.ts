import type { IntegrationProvider } from "@reintersect/database";
import type { GithubInstallStatus } from "#schema/integrations";
import type {
  BeginIntegrationOptions,
  CompleteIntegrationOptions,
  DisconnectIntegrationOptions,
  EnsureFreshCredentialsOptions,
  EnsureFreshForMemberOptions,
  GetIntegrationCredentialsOptions,
  IntegrationConnectionSummary,
  IntegrationCredentials,
  IntegrationFreshness,
  IntegrationFreshnessOutcome,
  IntegrationsError,
} from "#types/integrations";
import { Context, type Effect, type Option } from "effect";

export type {
  FreshnessOutcome,
  IntegrationFreshness,
  IntegrationFreshnessOutcome,
  IntegrationsError,
} from "#types/integrations";

export interface BegunIntegration {
  readonly authorizeUrl: string;
}

export interface GithubInstallState {
  readonly status: GithubInstallStatus;
  readonly installUrl: string;
}

export interface ReconcileGithubInstallationOptions {
  readonly memberId: string;
  readonly requested: boolean;
}

export interface CompletedIntegration {
  readonly connectionId: string;
  readonly accountLabel: string | null;
  readonly returnTo: string | null;
}

export class Integrations extends Context.Tag("@reintersect/effect/services/Integrations")<
  Integrations,
  {
    begin: <P extends IntegrationProvider>(
      options: BeginIntegrationOptions<P> & { readonly returnTo: string | null },
    ) => Effect.Effect<BegunIntegration, IntegrationsError>;
    complete: <P extends IntegrationProvider>(
      options: CompleteIntegrationOptions<P>,
    ) => Effect.Effect<CompletedIntegration, IntegrationsError>;
    getCredentials: <P extends IntegrationProvider>(
      options: GetIntegrationCredentialsOptions<P>,
    ) => Effect.Effect<Option.Option<IntegrationCredentials<P>>, IntegrationsError>;
    ensureFresh: <P extends IntegrationProvider>(
      options: EnsureFreshCredentialsOptions<P>,
    ) => Effect.Effect<Option.Option<IntegrationFreshness<P>>, IntegrationsError>;
    ensureFreshForMember: (
      options: EnsureFreshForMemberOptions,
    ) => Effect.Effect<ReadonlyArray<IntegrationFreshnessOutcome>>;
    listForMember: (
      memberId: string,
    ) => Effect.Effect<
      ReadonlyArray<IntegrationConnectionSummary<IntegrationProvider>>,
      IntegrationsError
    >;
    disconnect: <P extends IntegrationProvider>(
      options: DisconnectIntegrationOptions<P>,
    ) => Effect.Effect<{ readonly removed: boolean }, IntegrationsError>;
    reconcileGithubInstallation: (
      options: ReconcileGithubInstallationOptions,
    ) => Effect.Effect<GithubInstallState, IntegrationsError>;
  }
>() {}
