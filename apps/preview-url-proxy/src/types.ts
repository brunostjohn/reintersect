import type {
  PreviewAuthorizationRequest,
  PreviewAuthorizationResponse,
} from "@reintersect/effect/previewUrls";
import type { Duration, Fiber, Option } from "effect";
import type { PreviewControlUnavailable } from "#errors";

export type AuthorizedPreview = Extract<PreviewAuthorizationResponse, { status: "authorized" }>;

export interface PreviewAuthorizeOptions {
  readonly publicUrl: URL;
  readonly origin: Option.Option<string>;
  readonly purpose: PreviewAuthorizationRequest["purpose"];
  readonly session: Option.Option<string>;
}

export interface PreviewAuthorizationKey {
  readonly backendUrl: string;
  readonly serviceSecret: string;
  readonly cookie: string | null;
  readonly hostname: string;
  readonly origin: string | null;
  readonly purpose: PreviewAuthorizationRequest["purpose"];
}

export interface SettledAuthorization {
  readonly response: PreviewAuthorizationResponse;
  readonly expiresAt: number;
}

export type PreviewRenewal = Fiber.Fiber<PreviewAuthorizationResponse, PreviewControlUnavailable>;

export interface PreviewAuthTiming {
  readonly desc: "grant" | "authorize";
  readonly elapsed: Duration.Duration;
}
