import type { ReactNode } from "react";
import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import type { ToolSearchView } from "@/lib/agents/types";
import { Option } from "effect";
import { View } from "react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import {
  activityIcon,
  searchToolsTitle,
  toolPartName,
} from "@/components/agents/agentActivityMeta";
import { toolSearchViewOf } from "@/lib/agents/connectorSearch";
import { SearchConnectorFindings } from "./SearchConnectorFindings";
import { SearchConnectorTargets } from "./SearchConnectorTargets";
import { useToolSearchConnections } from "./useToolSearchConnections";

const settledViewOf = (part: AgentActivityPart) =>
  part.state === "output-available" ? toolSearchViewOf(part.output) : Option.none();

interface SearchConnectorRowProps {
  part: AgentActivityPart;
  view: ToolSearchView;
}

const SearchConnectorRow = ({ part, view }: SearchConnectorRowProps) => {
  const connections = useToolSearchConnections(view);

  return (
    <AgentActivityRow
      testID="searchConnectorRow"
      icon={activityIcon(toolPartName(part), part.state)}
      title={searchToolsTitle({ input: part.input, output: part.output, state: part.state })}
      aside={
        connections.known && connections.targets.length > 0 ? (
          <SearchConnectorTargets targets={connections.targets} connections={connections} />
        ) : undefined
      }
    >
      {view.queries.length > 0 ? (
        <SearchConnectorFindings queries={view.queries} connectorOf={connections.connectorOf} />
      ) : undefined}
    </AgentActivityRow>
  );
};

export interface AgentSearchConnectorProps {
  part: AgentActivityPart;
  fallback: ReactNode;
}

export const AgentSearchConnector = ({ part, fallback }: AgentSearchConnectorProps) =>
  Option.match(settledViewOf(part), {
    onNone: () => fallback,
    onSome: (view) => <SearchConnectorRow part={part} view={view} />,
  });

export const SearchConnectorDetail = ({ view }: { view: ToolSearchView }) => {
  const connections = useToolSearchConnections(view);

  return (
    <View className="gap-2">
      {view.queries.length > 0 ? (
        <SearchConnectorFindings queries={view.queries} connectorOf={connections.connectorOf} />
      ) : null}
      {connections.known && connections.targets.length > 0 ? (
        <SearchConnectorTargets targets={connections.targets} connections={connections} />
      ) : null}
    </View>
  );
};
