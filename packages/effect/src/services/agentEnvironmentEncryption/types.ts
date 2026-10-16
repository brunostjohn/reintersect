import type { Redacted } from "effect";

export type AppSecretPurpose =
  | "integration-credential"
  | "app-signing-key"
  | "app-env-var"
  | "mcp-connection-credential"
  | "mcp-connector-client-secret"
  | "mcp-registration-client-secret"
  | "app-install-config"
  | "cli-device-key";

export interface AppSecretBinding {
  readonly purpose: AppSecretPurpose;
  readonly subject: ReadonlyArray<string>;
}

export interface SealAppSecretOptions extends AppSecretBinding {
  readonly value: Redacted.Redacted<string>;
}

export interface OpenAppSecretOptions extends AppSecretBinding {
  readonly envelope: string;
}
