import { m } from "@reintersect/copy/messages";
import {
  PersonalCodingSection,
  WorkspaceCodingSection,
} from "@/components/settings/agents/AgentMemoryCoding";
import { AgentMemoryProfile } from "@/components/settings/agents/AgentMemoryProfile";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";

interface AgentMemoryProps {
  workspace?: boolean;
}

export const AgentMemory = ({ workspace = false }: AgentMemoryProps) => {
  const { me, isAdminOrOwner } = useMe();
  const nounPlural = useAgentNoun().lowerPlural;

  if (workspace && !me) {
    return <SettingsScaffold title={m.common_labels_memory()}>{null}</SettingsScaffold>;
  }

  if (workspace && !isAdminOrOwner) {
    return <AgentSettingsUnavailable title={m.common_labels_memory()} />;
  }

  return (
    <SettingsScaffold
      testID={workspace ? "workspaceAgentMemoryScreen" : "personalAgentMemoryScreen"}
      title={m.common_labels_memory()}
    >
      {!workspace ? <AgentMemoryProfile scope="member" nounPlural={nounPlural} /> : null}
      <AgentMemoryProfile scope="workspace" nounPlural={nounPlural} />
      {workspace ? <WorkspaceCodingSection /> : <PersonalCodingSection nounPlural={nounPlural} />}
    </SettingsScaffold>
  );
};
