import type { Option } from "effect";
import type { IntegrationManifest } from "./integrationManifest";

export interface IntegrationAppIdentity {
  readonly appId: string;
  readonly slug: string;
  readonly name: string;
  readonly system?: boolean;
  readonly iconAssetId: string | null;
  readonly iconTransformedAt?: number | null;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
}

export interface InstalledIntegrationApp extends IntegrationAppIdentity {
  readonly installId: string;
  readonly dev: boolean;
  readonly invocable?: boolean;
  readonly versionId: string;
  readonly manifest: Option.Option<IntegrationManifest>;
}

export interface IntegrationInstalledConnector {
  readonly connectorId: string;
  readonly slug: string;
  readonly name: string;
  readonly app: IntegrationAppIdentity | null;
}

export interface IntegrationInstalledAppsSource {
  readonly apps: ReadonlyArray<InstalledIntegrationApp>;
  readonly connectors: ReadonlyArray<IntegrationInstalledConnector>;
}

export interface InstalledAppsLookup {
  readonly byAppId: (appId: string | undefined) => Option.Option<InstalledIntegrationApp>;
  readonly connectorById: (
    connectorId: string | undefined,
  ) => Option.Option<IntegrationInstalledConnector>;
}
