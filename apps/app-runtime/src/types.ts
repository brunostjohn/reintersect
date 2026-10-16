import type {
  ReintersectAppEgressCredentialsRequest,
  ReintersectAppInboundLookup,
  ReintersectAppRuntimeTailEntry,
} from "@reintersect/api/apps/runtime";
import type { Data } from "effect";

export type BackendBindings = Pick<
  CloudflareBindings,
  "APP_RUNTIME_BACKEND_URL" | "APP_RUNTIME_CALLBACK_KEY"
>;

export interface GatewayBindings extends BackendBindings {
  readonly installId?: unknown;
  readonly appId?: unknown;
  readonly versionId?: unknown;
  readonly egressHosts?: unknown;
}

export type Ingress = "dispatch" | "inbound";

export interface AppIdentity {
  readonly appId: string;
  readonly installId: string | null;
  readonly versionId: string;
}

export interface AppTailProps extends AppIdentity {
  readonly scriptName: string;
}

export interface InvocationLimits {
  readonly cpuMs: number;
  readonly subRequests: number;
}

export interface LimitedEntrypointOptions extends WorkerStubEntrypointOptions {
  readonly limits: InvocationLimits;
}

export interface VerifiedDispatch {
  readonly webhookId: string;
  readonly timestamp: number;
  readonly target: string;
}

export type RuntimeRoute = Data.TaggedEnum<{
  Install: { readonly installId: string; readonly path: string };
  Preview: { readonly previewId: string; readonly path: string };
  InboundApp: { readonly appId: string; readonly path: string };
  InboundSlug: { readonly slug: string; readonly path: string };
}>;

export type DispatchRoute = Extract<RuntimeRoute, { readonly _tag: "Install" | "Preview" }>;

export type InboundRoute = Extract<RuntimeRoute, { readonly _tag: "InboundApp" | "InboundSlug" }>;

export interface CredentialLookup {
  readonly backend: BackendBindings;
  readonly request: ReintersectAppEgressCredentialsRequest;
}

export interface InboundTargetLookup {
  readonly backend: BackendBindings;
  readonly lookup: ReintersectAppInboundLookup;
}

export interface LogBatch {
  readonly entries: ReadonlyArray<ReintersectAppRuntimeTailEntry>;
  readonly bytes: number;
}
