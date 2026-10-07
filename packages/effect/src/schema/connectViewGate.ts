import { Schema } from "effect";
import { type ConnectViewPathOptions, connectViewPath } from "./permalinkUrls";

const ConnectViewGateProviderSchema = Schema.Literal("slack", "discord");

export const ConnectViewGatePurposeSchema = Schema.Literal("page", "og");

export type ConnectViewGatePurpose = Schema.Schema.Type<typeof ConnectViewGatePurposeSchema>;

export const ConnectViewGateStateSchema = Schema.Literal("open", "ended", "rotated");

export type ConnectViewGateState = Schema.Schema.Type<typeof ConnectViewGateStateSchema>;

export const ConnectViewGateSchema = Schema.Struct({
  hostWorkspaceName: Schema.String,
  hostWorkspaceLogoUrl: Schema.NullOr(Schema.String),
  provider: ConnectViewGateProviderSchema,
  state: ConnectViewGateStateSchema,
});

export type ConnectViewGate = Schema.Schema.Type<typeof ConnectViewGateSchema>;

export const connectViewAuthPath = (view: ConnectViewPathOptions) =>
  `${connectViewPath(view)}/auth`;

export const ConnectViewSignInBindingSchema = Schema.String.pipe(Schema.pattern(/^[0-9a-f]{64}$/u));

export const CONNECT_VIEW_SIGN_IN_BINDING_PARAM = "binding";

export interface ConnectViewSignInUrlOptions extends ConnectViewPathOptions {
  readonly backendUrl: string;
  readonly binding: string;
}

export const connectViewSignInUrl = ({
  backendUrl,
  connectionId,
  key,
  binding,
}: ConnectViewSignInUrlOptions) => {
  const url = new URL(
    `${backendUrl.replace(/\/+$/u, "")}/connect/view/${encodeURIComponent(connectionId)}/${encodeURIComponent(key)}/auth/begin`,
  );

  url.searchParams.set(CONNECT_VIEW_SIGN_IN_BINDING_PARAM, binding);

  return url.toString();
};

export const CONNECT_VIEW_HANDOFF_PARAM = "handoff";

export const CONNECT_VIEW_GATE_PARAM = "gate";

export const ConnectViewGateOutcomeSchema = Schema.Literal("not_member", "pending", "failed");

export type ConnectViewGateOutcome = Schema.Schema.Type<typeof ConnectViewGateOutcomeSchema>;

export const ConnectViewHandoffSchema = Schema.Struct({
  handoff: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  binding: ConnectViewSignInBindingSchema,
});

export const ConnectViewSessionSchema = Schema.Struct({
  token: Schema.String,
  expiresAt: Schema.DateTimeUtc,
  displayName: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
  provider: ConnectViewGateProviderSchema,
});

export type ConnectViewSession = Schema.Schema.Type<typeof ConnectViewSessionSchema>;
