import type { Redacted } from "effect";
import type { AppEnvironmentName } from "#services/apps/registry/types";

export type AppRuntimeEnvironmentName = "production" | "staging";

export interface AppRuntimeSettings {
  readonly environment: AppRuntimeEnvironmentName;
  readonly root: string;
  readonly dispatchOrigin: string;
  readonly namespace: string;
  readonly bundleBucket: string;
  readonly tailConsumer: string;
}

export interface AppRuntimeBinding {
  readonly name: string;
  readonly value: Redacted.Redacted<string>;
  readonly secret: boolean;
}

export interface PutAppBundleOptions {
  readonly bucket: string;
  readonly sha: string;
  readonly bytes: Uint8Array;
}

export interface GetAppBundleOptions {
  readonly bucket: string;
  readonly sha: string;
}

export interface PutAppScriptOptions {
  readonly namespace: string;
  readonly script: string;
  readonly bundle: Uint8Array;
  readonly compatibilityDate: string;
  readonly bindings: ReadonlyArray<AppRuntimeBinding>;
  readonly tags: ReadonlyArray<string>;
  readonly tailConsumer: string;
}

export interface DeleteAppScriptsOptions {
  readonly namespace: string;
  readonly tag: string;
}

export type AppRuntimeKillTarget = { readonly appId: string } | { readonly organizationId: string };

export interface AppScriptTagsOptions {
  readonly appId: string;
  readonly organizationId: string;
  readonly versionId: string;
}

export interface LoadAppRuntimeEnvOptions {
  readonly appId: string;
  readonly environment: AppEnvironmentName;
}

export interface AppRuntimeEnvVarRow {
  readonly key: string;
  readonly isSecret: boolean;
  readonly valueEnvelope: string;
}

export interface AppRuntimeEnvSource extends LoadAppRuntimeEnvOptions {
  readonly baseUrl: string;
  readonly clientId: string;
  readonly signingKeyEnvelope: string;
  readonly envVars: ReadonlyArray<AppRuntimeEnvVarRow>;
}

export type AppRuntimeDispatchRoute =
  | { readonly kind: "install"; readonly installId: string }
  | { readonly kind: "preview"; readonly previewId: string };

export interface AppHostedDeployment {
  readonly appId: string;
  readonly organizationId: string;
  readonly versionId: string;
  readonly versionNumber: number;
  readonly script: string;
}

export interface ReadAppRuntimeLogsOptions {
  readonly appId: string;
  readonly limit: number;
}
