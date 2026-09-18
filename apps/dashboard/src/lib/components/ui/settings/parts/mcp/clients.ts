import type { Component } from "svelte";
import type { McpClient, McpClientId } from "./types";
import Braces from "@lucide/svelte/icons/braces";
import SquareTerminal from "@lucide/svelte/icons/square-terminal";
import { Array, Option } from "effect";
import LogoOnly from "$lib/components/LogoOnly.svelte";
import ClaudeIcon from "$lib/components/ui/settings/parts/agents/ClaudeCodeIcon.svelte";
import OpenAIIcon from "$lib/components/ui/settings/parts/agents/OpenAIIcon.svelte";
import ClaudeCodeIcon from "./ClaudeCodeIcon.svelte";
import CursorIcon from "./CursorIcon.svelte";

export const MCP_APPROVAL_STEP = "Pick a workspace, then choose Allow access.";

export const PLUGIN_REPOSITORY_URL = "https://github.com/reintersect/agent-plugins";

const PLUGIN_MARKETPLACE = "reintersect/agent-plugins";

const PLUGIN_BINDING_STEP = `${MCP_APPROVAL_STEP} This machine stays signed in to that workspace.`;

export const CLIENT_ICONS: Record<McpClientId, Component> = {
  claude: ClaudeIcon,
  "claude-code": ClaudeCodeIcon,
  codex: OpenAIIcon,
  cursor: CursorIcon,
  opencode: SquareTerminal,
  chatgpt: OpenAIIcon,
  "coding-agents": LogoOnly,
  other: Braces,
};

const jsonSnippet = (value: Record<string, unknown>) => ({
  label: "the config",
  language: "json" as const,
  value: JSON.stringify(value, null, 2),
});

const urlSnippet = (serverUrl: string) => ({
  label: "the server URL",
  language: "text" as const,
  value: serverUrl,
});

const textSnippet = (label: string, value: string) => ({
  label,
  language: "text" as const,
  value,
});

const bashSnippet = (label: string, lines: ReadonlyArray<string>) => ({
  label,
  language: "bash" as const,
  value: lines.join("\n"),
});

const marketplaceInstall = (cli: string, installVerb: string) =>
  bashSnippet("the install commands", [
    `${cli} plugin marketplace add ${PLUGIN_MARKETPLACE}`,
    `${cli} plugin ${installVerb} reintersect@reintersect`,
  ]);

export const PLUGIN_HOSTS: ReadonlyArray<McpClient> = [
  {
    id: "claude-code",
    label: "Claude Code",
    icon: CLIENT_ICONS["claude-code"],
    steps: () => [
      { title: "Install the plugin", snippet: marketplaceInstall("claude", "install") },
      {
        title: "Sign in",
        description:
          "Run it inside Claude Code. It opens your browser and prints the URL, so it works over SSH.",
        snippet: textSnippet("the command", "/reintersect:login"),
      },
      { title: "Approve in the browser", description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "codex",
    label: "Codex",
    icon: CLIENT_ICONS.codex,
    steps: () => [
      { title: "Install the plugin", snippet: marketplaceInstall("codex", "add") },
      {
        title: "Sign in",
        description:
          "Run it inside Codex. It opens your browser and prints the URL, so it works over SSH.",
        snippet: textSnippet("the command", "/reintersect:login"),
      },
      { title: "Approve in the browser", description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "cursor",
    label: "Cursor",
    icon: CLIENT_ICONS.cursor,
    steps: () => [
      {
        title: "Install the plugin",
        snippet: bashSnippet("the install commands", [
          `cursor-agent plugin marketplace add https://github.com/${PLUGIN_MARKETPLACE}`,
          "cursor-agent plugin install reintersect@reintersect",
        ]),
      },
      {
        title: "Sign in from a terminal",
        description: "Cursor has no slash commands, so sign in from your shell instead.",
        snippet: bashSnippet("the command", [
          "node ~/.cursor/plugins/*/reintersect/dist/reintersect-agent.mjs login",
        ]),
      },
      { title: "Approve in the browser", description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "opencode",
    label: "OpenCode",
    icon: CLIENT_ICONS.opencode,
    steps: () => [
      {
        title: "Add the plugin to opencode.json",
        description: "In the project, or in ~/.config/opencode/opencode.json for every project.",
        snippet: jsonSnippet({
          plugin: ["@reintersect/opencode"],
          mcp: {
            reintersect: {
              type: "local",
              command: ["npx", "-y", "@reintersect/opencode", "mcp"],
            },
          },
        }),
      },
      {
        title: "Sign in",
        description: "Run it inside OpenCode. It opens your browser and prints the URL.",
        snippet: textSnippet("the command", "/reintersect-login"),
      },
      { title: "Approve in the browser", description: PLUGIN_BINDING_STEP },
    ],
  },
];

export const MCP_CLIENTS: ReadonlyArray<McpClient> = [
  {
    id: "claude",
    label: "Claude",
    icon: CLIENT_ICONS.claude,
    steps: (serverUrl) => [
      {
        title: "Add a custom connector",
        description:
          "In Claude Desktop, open Settings → Connectors, then choose Add custom connector.",
      },
      { title: "Paste the server URL", snippet: urlSnippet(serverUrl) },
      {
        title: "Click Connect",
        description: `Claude opens a Reintersect tab. ${MCP_APPROVAL_STEP}`,
      },
    ],
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    icon: CLIENT_ICONS.chatgpt,
    steps: (serverUrl) => [
      {
        title: "Turn on Developer mode",
        description: "In ChatGPT: Settings → Connectors → Advanced.",
      },
      {
        title: "Add a connector",
        description: "Name it Reintersect, paste the URL, and pick OAuth for authentication.",
        snippet: urlSnippet(serverUrl),
      },
      { title: "Approve in the browser", description: MCP_APPROVAL_STEP },
    ],
  },
  {
    id: "other",
    label: "Other",
    icon: CLIENT_ICONS.other,
    steps: (serverUrl) => [
      { title: "Point your client at the endpoint", snippet: urlSnippet(serverUrl) },
      {
        title: "Use Streamable HTTP",
        description:
          "Auth is OAuth 2.1 with dynamic client registration, so there's no token to paste.",
      },
      {
        title: "Approve the connection",
        description: `Your client registers itself and opens a Reintersect tab. ${MCP_APPROVAL_STEP}`,
      },
    ],
  },
];

const CLIENT_NAME_PATTERNS = [
  { pattern: /\breintersect for coding agents\b/u, id: "coding-agents" },
  { pattern: /\bclaude[\s-]?code\b/u, id: "claude-code" },
  { pattern: /\bclaude\b/u, id: "claude" },
  { pattern: /\bcodex\b/u, id: "codex" },
  { pattern: /\bcursor\b/u, id: "cursor" },
  { pattern: /\bopencode\b/u, id: "opencode" },
  { pattern: /\b(?:chatgpt|openai)\b/u, id: "chatgpt" },
] as const satisfies ReadonlyArray<{ pattern: RegExp; id: McpClientId }>;

export const matchClientId = (name: string) => {
  const normalised = name.trim().toLowerCase();

  return Array.findFirst(CLIENT_NAME_PATTERNS, ({ pattern }) => pattern.test(normalised)).pipe(
    Option.map(({ id }) => id as McpClientId),
    Option.getOrUndefined,
  );
};
