import type { Data } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";

export type IntegrationTurnUser = TurnUser;

export type IntegrationToolMode = "attended" | "unattended";

export type JsonSchemaObject = Readonly<Record<string, unknown>>;

export interface AgentManifestAction {
  readonly name: string;
  readonly description?: string;
  readonly args?: JsonSchemaObject;
  readonly input?: JsonSchemaObject;
  readonly hints: { readonly readOnly: boolean; readonly destructive: boolean };
  readonly agent: boolean;
}

export interface AgentManifestBlock {
  readonly type: string;
  readonly title: string;
  readonly description?: string;
  readonly insertable: boolean;
  readonly props?: JsonSchemaObject;
  readonly actions: ReadonlyArray<AgentManifestAction>;
}

export interface AgentApp {
  readonly installId: string;
  readonly appId: string;
  readonly slug: string;
  readonly name: string;
  readonly trusted: boolean;
  readonly blocks: ReadonlyArray<AgentManifestBlock>;
}

export interface IntegrationActionRequest {
  readonly blockId: string;
  readonly args?: Readonly<Record<string, unknown>>;
  readonly input?: Readonly<Record<string, unknown>>;
}

export type IntegrationInsertHost =
  | { readonly kind: "chat" }
  | { readonly kind: "reply"; readonly circleId: string; readonly conversationId: string };

export interface IntegrationInsertRequest {
  readonly props: Readonly<Record<string, unknown>>;
  readonly circleId?: string;
}

export interface McpConnectionResumeOutcome {
  readonly outcome: "connected" | "cancelled" | "failed";
  readonly reason?: string;
}

export interface StoredActionRef {
  readonly ref: string;
  readonly args: unknown;
}

export type ActionRefChoice = Data.TaggedEnum<{
  Chosen: { readonly ref: string };
  NotOffered: { readonly offered: ReadonlyArray<Readonly<Record<string, unknown>>> };
  Ambiguous: { readonly offered: ReadonlyArray<Readonly<Record<string, unknown>>> };
}>;
