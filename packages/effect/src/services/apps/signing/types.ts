import type { Headers } from "@effect/platform";
import type { Array, Redacted } from "effect";

export type AppWebhookSecrets = Array.NonEmptyReadonlyArray<Redacted.Redacted<string>>;

export type AppWebhookDeliveryClass = "interactive" | "lifecycle";

export interface SignAppWebhookOptions {
  readonly secrets: AppWebhookSecrets;
  readonly webhookId: string;
  readonly timestamp: number;
  readonly body: string;
}

export interface AppWebhookHeadersOptions {
  readonly secrets: AppWebhookSecrets;
  readonly webhookId: string;
  readonly body: string;
  readonly deliveryClass: AppWebhookDeliveryClass;
  readonly installId: string;
}

export interface VerifyAppWebhookOptions {
  readonly secrets: AppWebhookSecrets;
  readonly headers: Headers.Input;
  readonly body: string;
}

export interface AppDispatchRequest {
  readonly method: string;
  readonly path: string;
  readonly webhookId: string;
  readonly timestamp: string;
  readonly target: string;
}

export interface VerifyAppDispatchOptions {
  readonly method: string;
  readonly path: string;
  readonly headers: Headers.Input;
}

export interface AppInstallTokenSubject {
  readonly installId: string;
  readonly appId: string;
  readonly workspaceId: string;
  readonly scopes: ReadonlyArray<string>;
}

export interface IssueAppCallTokenOptions extends AppInstallTokenSubject {
  readonly audience: string;
  readonly memberId: string;
  readonly agentConversationId?: string;
}

export interface IssueAppInteractionTokenOptions extends AppInstallTokenSubject {
  readonly blockId: string;
  readonly invocationId: string;
}

export interface VerifyAppCallTokenOptions {
  readonly token: string;
  readonly audience: string;
}

export interface AppPublicJwk {
  readonly kty: "EC";
  readonly crv: "P-256";
  readonly alg: "ES256";
  readonly use: "sig";
  readonly kid: string;
  readonly x: string;
  readonly y: string;
}

export interface AppJwtKey {
  readonly kid: string;
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
  readonly publicJwk: AppPublicJwk;
}
