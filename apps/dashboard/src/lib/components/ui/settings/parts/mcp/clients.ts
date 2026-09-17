import type { McpClient, McpClientId } from "./types";
import Braces from "@lucide/svelte/icons/braces";
import Terminal from "@lucide/svelte/icons/terminal";
import { Array, Option } from "effect";
import ClaudeIcon from "$lib/components/ui/settings/parts/agents/ClaudeCodeIcon.svelte";
import OpenAIIcon from "$lib/components/ui/settings/parts/agents/OpenAIIcon.svelte";
import ClaudeCodeIcon from "./ClaudeCodeIcon.svelte";
import CursorIcon from "./CursorIcon.svelte";

export const MCP_APPROVAL_STEP = "Pick a workspace, then choose Allow access.";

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

const PLUGIN_MARKETPLACE = "reintersect/agent-plugins";

export const MCP_CLIENTS: ReadonlyArray<McpClient> = [
  {
    id: "coding-agents",
    label: "Coding agents",
    icon: Terminal,
    steps: () => [
      {
        title: "Install the plugin",
        description: `Cursor: cursor-agent plugin marketplace add https://github.com/${PLUGIN_MARKETPLACE}, then install Reintersect from Customize. Codex: codex plugin marketplace add ${PLUGIN_MARKETPLACE}, then codex plugin add reintersect@reintersect. OpenCode: add "@reintersect/opencode" to the plugin array in opencode.json plus the mcp entry from its README.`,
        snippet: {
          label: "the Claude Code commands",
          language: "bash",
          value: `claude plugin marketplace add ${PLUGIN_MARKETPLACE} && claude plugin install reintersect@reintersect`,
        },
      },
      {
        title: "Sign in once",
        description:
          "Run it in any of the agents (/reintersect-login in OpenCode); the browser opens once per machine.",
        snippet: textSnippet("the command", "/reintersect:login"),
      },
      {
        title: "Approve in the browser",
        description: `${MCP_APPROVAL_STEP} From then on your coding agent recalls what Reintersect knows about the repository and the team, and sends what it learns back.`,
      },
    ],
  },
  {
    id: "claude",
    label: "Claude",
    icon: ClaudeIcon,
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
    id: "claude-code",
    label: "Claude Code",
    icon: ClaudeCodeIcon,
    steps: (serverUrl) => [
      {
        title: "Run this in your terminal",
        snippet: {
          label: "the command",
          language: "bash",
          value: `claude mcp add --transport http reintersect ${serverUrl}`,
        },
      },
      {
        title: "Sign in from Claude Code",
        description: "Run /mcp, select reintersect, then choose Authenticate.",
        snippet: textSnippet("/mcp", "/mcp"),
      },
      {
        title: "Approve in the browser",
        description: `${MCP_APPROVAL_STEP} Claude Code stores the token itself, so there's nothing to paste back.`,
      },
    ],
  },
  {
    id: "cursor",
    label: "Cursor",
    icon: CursorIcon,
    steps: (serverUrl) => [
      {
        title: "Open Settings → MCP → New MCP server",
        description: "Cursor opens mcp.json for editing.",
      },
      {
        title: "Add this entry",
        snippet: jsonSnippet({ mcpServers: { reintersect: { url: serverUrl } } }),
      },
      {
        title: 'Click "Needs login" next to reintersect',
        description: `A browser tab opens. ${MCP_APPROVAL_STEP}`,
      },
    ],
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    icon: OpenAIIcon,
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
    icon: Braces,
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
  { pattern: /\bcursor\b/u, id: "cursor" },
  { pattern: /\b(?:chatgpt|openai)\b/u, id: "chatgpt" },
] as const satisfies ReadonlyArray<{ pattern: RegExp; id: McpClientId }>;

export const matchClientId = (name: string) => {
  const normalised = name.trim().toLowerCase();

  return Array.findFirst(CLIENT_NAME_PATTERNS, ({ pattern }) => pattern.test(normalised)).pipe(
    Option.map(({ id }) => id as McpClientId),
    Option.getOrUndefined,
  );
};
