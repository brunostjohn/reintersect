import type { Component } from "svelte";

export type McpClientId =
  | "claude"
  | "claude-code"
  | "codex"
  | "cursor"
  | "opencode"
  | "chatgpt"
  | "coding-agents"
  | "other";

export type McpSnippetLanguage = "bash" | "json" | "text";

export interface McpSetupSnippet {
  readonly value: string;
  readonly language: McpSnippetLanguage;
  readonly label: string;
}

export interface McpSetupStep {
  readonly title: string;
  readonly description?: string;
  readonly snippet?: McpSetupSnippet;
}

export interface McpClient {
  readonly id: McpClientId;
  readonly label: string;
  readonly icon: Component;
  readonly steps: (serverUrl: string) => ReadonlyArray<McpSetupStep>;
}

export interface McpConnectionRow {
  readonly clientId: string;
  readonly name: string;
  readonly client: McpClientId | undefined;
  readonly logo: string | null;
  readonly version: string | null;
  readonly connectedAt: Date;
  readonly lastUsedAt: Date | null;
  readonly needsReconnect: boolean;
}
