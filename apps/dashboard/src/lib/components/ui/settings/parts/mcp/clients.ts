import type { Component } from "svelte";
import type { McpClient, McpClientId } from "./types";
import Braces from "@lucide/svelte/icons/braces";
import SquareTerminal from "@lucide/svelte/icons/square-terminal";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import LogoOnly from "$lib/components/LogoOnly.svelte";
import ClaudeIcon from "$lib/components/ui/settings/parts/agents/ClaudeCodeIcon.svelte";
import OpenAIIcon from "$lib/components/ui/settings/parts/agents/OpenAIIcon.svelte";
import ClaudeCodeIcon from "./ClaudeCodeIcon.svelte";
import CursorIcon from "./CursorIcon.svelte";

export const MCP_APPROVAL_STEP = m.settings_user_mcp_approval_step();

export const PLUGIN_REPOSITORY_URL = "https://github.com/reintersect/agent-plugins";

const PLUGIN_MARKETPLACE = "reintersect/agent-plugins";

const PLUGIN_BINDING_STEP = m.settings_user_mcp_plugin_binding_step({
  approvalStep: MCP_APPROVAL_STEP,
});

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
  label: m.settings_user_mcp_snippet_config(),
  language: "json" as const,
  value: JSON.stringify(value, null, 2),
});

const urlSnippet = (serverUrl: string) => ({
  label: m.settings_user_mcp_snippet_server_url(),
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
  bashSnippet(m.settings_user_mcp_snippet_install_commands(), [
    // i18n-ignore: shell command
    `${cli} plugin marketplace add ${PLUGIN_MARKETPLACE}`,
    // i18n-ignore: shell command
    `${cli} plugin ${installVerb} reintersect@reintersect`,
  ]);

export const PLUGIN_HOSTS: ReadonlyArray<McpClient> = [
  {
    id: "claude-code",
    // i18n-ignore: product name
    label: "Claude Code",
    icon: CLIENT_ICONS["claude-code"],
    steps: () => [
      {
        title: m.common_actions_install_the_plugin(),
        snippet: marketplaceInstall("claude", "install"),
      },
      {
        title: m.common_actions_sign_in(),
        description: m.settings_user_mcp_step_claude_code_sign_in_description(),
        snippet: textSnippet(m.settings_user_mcp_snippet_command(), "/reintersect:login"),
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "codex",
    // i18n-ignore: product name
    label: "Codex",
    icon: CLIENT_ICONS.codex,
    steps: () => [
      {
        title: m.common_actions_install_the_plugin(),
        snippet: marketplaceInstall("codex", "add"),
      },
      {
        title: m.common_actions_sign_in(),
        description: m.settings_user_mcp_step_codex_sign_in_description(),
        snippet: textSnippet(m.settings_user_mcp_snippet_command(), "/reintersect:login"),
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "cursor",
    // i18n-ignore: product name
    label: "Cursor",
    icon: CLIENT_ICONS.cursor,
    steps: () => [
      {
        title: m.common_actions_install_the_plugin(),
        snippet: bashSnippet(m.settings_user_mcp_snippet_install_commands(), [
          `cursor-agent plugin marketplace add https://github.com/${PLUGIN_MARKETPLACE}`,
          "cursor-agent plugin install reintersect@reintersect",
        ]),
      },
      {
        title: m.settings_user_mcp_step_sign_in_from_terminal(),
        description: m.settings_user_mcp_step_cursor_sign_in_description(),
        snippet: bashSnippet(m.settings_user_mcp_snippet_command(), [
          "node ~/.cursor/plugins/*/reintersect/dist/reintersect-agent.mjs login",
        ]),
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: PLUGIN_BINDING_STEP },
    ],
  },
  {
    id: "opencode",
    // i18n-ignore: product name
    label: "OpenCode",
    icon: CLIENT_ICONS.opencode,
    steps: () => [
      {
        title: m.settings_user_mcp_step_opencode_add_plugin(),
        description: m.settings_user_mcp_step_opencode_add_plugin_description(),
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
        title: m.common_actions_sign_in(),
        description: m.settings_user_mcp_step_opencode_sign_in_description(),
        snippet: textSnippet(m.settings_user_mcp_snippet_command(), "/reintersect-login"),
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: PLUGIN_BINDING_STEP },
    ],
  },
];

export const MCP_CLIENTS: ReadonlyArray<McpClient> = [
  {
    id: "claude",
    // i18n-ignore: product name
    label: "Claude",
    icon: CLIENT_ICONS.claude,
    steps: (serverUrl) => [
      {
        title: m.settings_user_mcp_step_claude_add_connector(),
        description: m.settings_user_mcp_step_claude_add_connector_description(),
      },
      { title: m.settings_user_mcp_step_paste_server_url(), snippet: urlSnippet(serverUrl) },
      {
        title: m.settings_user_mcp_step_click_connect(),
        description: m.settings_user_mcp_step_claude_click_connect_description({
          approvalStep: MCP_APPROVAL_STEP,
        }),
      },
    ],
  },
  {
    id: "chatgpt",
    // i18n-ignore: product name
    label: "ChatGPT",
    icon: CLIENT_ICONS.chatgpt,
    steps: (serverUrl) => [
      {
        title: m.settings_user_mcp_step_chatgpt_developer_mode(),
        description: m.settings_user_mcp_step_chatgpt_developer_mode_description(),
      },
      {
        title: m.settings_user_mcp_step_chatgpt_add_connector(),
        description: m.settings_user_mcp_step_chatgpt_add_connector_description(),
        snippet: urlSnippet(serverUrl),
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: MCP_APPROVAL_STEP },
    ],
  },
  {
    id: "other",
    label: m.settings_user_mcp_client_other(),
    icon: CLIENT_ICONS.other,
    steps: (serverUrl) => [
      { title: m.settings_user_mcp_step_point_at_endpoint(), snippet: urlSnippet(serverUrl) },
      {
        title: m.settings_user_mcp_step_streamable_http(),
        description: m.settings_user_mcp_step_streamable_http_description(),
      },
      {
        title: m.settings_user_mcp_step_approve_connection(),
        description: m.settings_user_mcp_step_approve_connection_description({
          approvalStep: MCP_APPROVAL_STEP,
        }),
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
