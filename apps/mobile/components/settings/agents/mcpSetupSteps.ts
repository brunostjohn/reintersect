import { m } from "@reintersect/copy/messages";

export type PluginId = "claude-code" | "codex" | "cursor" | "opencode";
export type McpClientId = "claude" | "chatgpt" | "other";

export interface SetupStep {
  title: string;
  description?: string;
  snippet?: string;
  snippetLabel?: string;
}

const approvalStep = () => m.settings_user_mcp_approval_step();

export const pluginSteps = (id: PluginId): SetupStep[] => {
  const approval = {
    title: m.settings_user_mcp_step_approve_in_browser(),
    description: m.settings_user_mcp_plugin_binding_step({ approvalStep: approvalStep() }),
  };
  if (id === "opencode") {
    return [
      {
        title: m.settings_user_mcp_step_opencode_add_plugin(),
        description: m.settings_user_mcp_step_opencode_add_plugin_description(),
        snippetLabel: m.settings_user_mcp_snippet_config(),
        snippet: JSON.stringify(
          {
            plugin: ["@reintersect/opencode"],
            mcp: {
              reintersect: {
                type: "local",
                command: ["npx", "-y", "@reintersect/opencode", "mcp"],
              },
            },
          },
          null,
          2,
        ),
      },
      {
        title: m.common_actions_sign_in(),
        description: m.settings_user_mcp_step_opencode_sign_in_description(),
        snippetLabel: m.settings_user_mcp_snippet_command(),
        snippet: "/reintersect-login",
      },
      approval,
    ];
  }

  const commands = {
    "claude-code":
      "claude plugin marketplace add reintersect/agent-plugins\nclaude plugin install reintersect@reintersect",
    codex:
      "codex plugin marketplace add reintersect/agent-plugins\ncodex plugin add reintersect@reintersect",
    cursor:
      "cursor-agent plugin marketplace add https://github.com/reintersect/agent-plugins\ncursor-agent plugin install reintersect@reintersect",
  } as const;
  const command = commands[id];
  const signIn =
    id === "cursor"
      ? "node ~/.cursor/plugins/*/reintersect/dist/reintersect-agent.mjs login"
      : "/reintersect:login";
  const signInDescriptions = {
    "claude-code": m.settings_user_mcp_step_claude_code_sign_in_description(),
    codex: m.settings_user_mcp_step_codex_sign_in_description(),
    cursor: m.settings_user_mcp_step_cursor_sign_in_description(),
  } as const;

  return [
    {
      title: m.common_actions_install_the_plugin(),
      snippetLabel: m.settings_user_mcp_snippet_install_commands(),
      snippet: command,
    },
    {
      title:
        id === "cursor"
          ? m.settings_user_mcp_step_sign_in_from_terminal()
          : m.common_actions_sign_in(),
      description: signInDescriptions[id],
      snippetLabel: m.settings_user_mcp_snippet_command(),
      snippet: signIn,
    },
    approval,
  ];
};

export const clientSteps = (id: McpClientId, serverUrl: string): SetupStep[] => {
  if (id === "claude") {
    return [
      {
        title: m.settings_user_mcp_step_claude_add_connector(),
        description: m.settings_user_mcp_step_claude_add_connector_description(),
      },
      {
        title: m.settings_user_mcp_step_paste_server_url(),
        snippetLabel: m.settings_user_mcp_snippet_server_url(),
        snippet: serverUrl,
      },
      {
        title: m.settings_user_mcp_step_click_connect(),
        description: m.settings_user_mcp_step_claude_click_connect_description({
          approvalStep: approvalStep(),
        }),
      },
    ];
  }
  if (id === "chatgpt") {
    return [
      {
        title: m.settings_user_mcp_step_chatgpt_developer_mode(),
        description: m.settings_user_mcp_step_chatgpt_developer_mode_description(),
      },
      {
        title: m.settings_user_mcp_step_chatgpt_add_connector(),
        description: m.settings_user_mcp_step_chatgpt_add_connector_description(),
        snippetLabel: m.settings_user_mcp_snippet_server_url(),
        snippet: serverUrl,
      },
      { title: m.settings_user_mcp_step_approve_in_browser(), description: approvalStep() },
    ];
  }
  return [
    {
      title: m.settings_user_mcp_step_point_at_endpoint(),
      snippetLabel: m.settings_user_mcp_snippet_server_url(),
      snippet: serverUrl,
    },
    {
      title: m.settings_user_mcp_step_streamable_http(),
      description: m.settings_user_mcp_step_streamable_http_description(),
    },
    {
      title: m.settings_user_mcp_step_approve_connection(),
      description: m.settings_user_mcp_step_approve_connection_description({
        approvalStep: approvalStep(),
      }),
    },
  ];
};
