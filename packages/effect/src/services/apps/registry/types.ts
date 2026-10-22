import type { Redacted } from "effect";
import type { AppAccessManifestSchema } from "./accessDigest";

export type AppAccessManifest = typeof AppAccessManifestSchema.Type;

export type AppAccessCategory =
  | "scopes"
  | "egress_hosts"
  | "domains"
  | "events"
  | "mcp"
  | "actions"
  | "message_actions";

export type AppEnvironmentName = "Preview" | "Production";

export interface AppEnvVarBindingOptions {
  readonly appId: string;
  readonly environment: AppEnvironmentName;
  readonly key: string;
}

export interface SealAppEnvVarOptions extends AppEnvVarBindingOptions {
  readonly value: Redacted.Redacted<string>;
}

export interface OpenAppEnvVarOptions extends AppEnvVarBindingOptions {
  readonly envelope: string;
}

export interface SealAppSigningKeyOptions {
  readonly appId: string;
  readonly secret: Redacted.Redacted<string>;
}

export interface ResealAppSigningKeyOptions {
  readonly appId: string;
  readonly envelope: string;
}

export interface AppSigningKeyEnvelopes {
  readonly appId: string;
  readonly signingKeyEnvelope: string;
  readonly previousSigningKeyEnvelope: string | null;
  readonly previousSigningKeyExpiresAt: Date | null;
}

export interface AppClientSecretCheck {
  readonly secret: Redacted.Redacted<string>;
  readonly hash: string;
}

export interface AppDomainChallengeOptions {
  readonly domain: string;
  readonly token: string;
}
