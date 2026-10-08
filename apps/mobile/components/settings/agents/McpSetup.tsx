import type { McpClientId, PluginId, SetupStep } from "@/components/settings/agents/mcpSetupSteps";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Fragment, useState } from "react";
import { View } from "react-native";
import { CodeBlock } from "@/components/settings/agents/CodeBlock";
import { clientSteps, pluginSteps } from "@/components/settings/agents/mcpSetupSteps";
import { SettingsValueRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
} from "@/components/settings/SettingsScaffold";

const StepList = ({ steps }: { steps: readonly SetupStep[] }) => (
  <>
    {steps.map((step, index) => (
      <Fragment key={step.title}>
        <SettingsRowDivider inset="none" />
        <View className="flex-row gap-3 px-4 py-4">
          <View className="mt-px size-6 items-center justify-center rounded-full bg-muted">
            <Text className="font-semibold text-xs tabular-nums">{index + 1}</Text>
          </View>
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-medium text-sm">{step.title}</Text>
            {step.description ? (
              <Text className="text-[13px] text-muted-foreground leading-[18px]">
                {step.description}
              </Text>
            ) : null}
            {step.snippet ? (
              <View className="mt-1">
                <CodeBlock
                  value={step.snippet}
                  copyLabel={m.settings_user_mcp_copy_snippet({
                    label: step.snippetLabel ?? m.settings_user_mcp_snippet_command(),
                  })}
                />
              </View>
            ) : null}
          </View>
        </View>
      </Fragment>
    ))}
  </>
);

export const McpSetup = ({ serverUrl }: { serverUrl: string }) => {
  const [plugin, setPlugin] = useState<PluginId>("claude-code");
  const [client, setClient] = useState<McpClientId>("claude");
  const pluginOptions: { value: PluginId; label: string }[] = [
    { value: "claude-code", label: m.mobile_agent_provider_claude_code() },
    { value: "codex", label: m.mobile_mcp_client_codex() },
    { value: "cursor", label: m.mobile_mcp_client_cursor() },
    { value: "opencode", label: m.mobile_mcp_client_opencode() },
  ];
  const clientOptions: { value: McpClientId; label: string }[] = [
    { value: "claude", label: m.mobile_mcp_client_claude() },
    { value: "chatgpt", label: m.mobile_mcp_client_chatgpt() },
    { value: "other", label: m.settings_user_mcp_client_other() },
  ];

  return (
    <>
      <View className="h-8" />
      <SettingsCard>
        <SettingsValueRow
          testID="mcpPluginPicker"
          label={m.settings_user_mcp_plugin_heading()}
          value={plugin}
          options={pluginOptions}
          onChange={setPlugin}
        />
        <StepList steps={pluginSteps(plugin)} />
      </SettingsCard>
      <SettingsFooter>
        {[
          m.settings_user_mcp_plugin_description_prefix(),
          m.settings_user_mcp_plugin_description_link(),
          m.settings_user_mcp_plugin_description_suffix(),
        ].join(" ")}
      </SettingsFooter>

      <View className="h-8" />
      <SettingsCard>
        <SettingsValueRow
          testID="mcpClientPicker"
          label={m.settings_user_mcp_clients_heading()}
          value={client}
          options={clientOptions}
          onChange={setClient}
        />
        <StepList steps={clientSteps(client, serverUrl)} />
      </SettingsCard>
      {client === "other" ? null : (
        <SettingsFooter>{m.settings_user_mcp_clients_description()}</SettingsFooter>
      )}
    </>
  );
};
