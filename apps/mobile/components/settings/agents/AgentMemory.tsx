import { m } from "@reintersect/copy/messages";
import { CardCell } from "@/components/lists/CardCell";
import { CodingRowView, useCodingMemory } from "@/components/settings/agents/AgentMemoryCoding";
import { AgentMemoryProfile } from "@/components/settings/agents/AgentMemoryProfile";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { SettingsSectionChrome } from "@/components/settings/SettingsSectionChrome";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";

interface AgentMemoryProps {
  workspace?: boolean;
}

export const AgentMemory = ({ workspace = false }: AgentMemoryProps) => {
  const { me, isAdminOrOwner } = useMe();
  const nounPlural = useAgentNoun().lowerPlural;
  const coding = useCodingMemory({
    workspace,
    enabled: !workspace || (me !== undefined && isAdminOrOwner),
  });

  if (workspace && !me) {
    return <SettingsScaffold title={m.common_labels_memory()}>{null}</SettingsScaffold>;
  }

  if (workspace && !isAdminOrOwner) {
    return <AgentSettingsUnavailable title={m.common_labels_memory()} />;
  }

  return (
    <SettingsList
      testID={workspace ? "workspaceAgentMemoryScreen" : "personalAgentMemoryScreen"}
      title={m.common_labels_memory()}
      header={
        <>
          {workspace ? null : <AgentMemoryProfile scope="member" nounPlural={nounPlural} />}
          <AgentMemoryProfile scope="workspace" nounPlural={nounPlural} />
        </>
      }
      items={coding.items}
      renderItem={(item) =>
        item.kind === "row" ? (
          <CardCell edge={item.edge} divided>
            <CodingRowView
              row={item.row}
              nounPlural={nounPlural}
              onRetry={coding.onRetry}
              onToggle={coding.onToggle}
            />
          </CardCell>
        ) : (
          <SettingsSectionChrome item={item} variant="section" />
        )
      }
    />
  );
};
