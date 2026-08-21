import type { Component } from "svelte";

export type McpClientId = "claude" | "claude-code" | "cursor" | "chatgpt" | "other";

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
