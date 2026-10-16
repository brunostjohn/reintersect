import type { ToolSearchQueryView } from "@/lib/agents/types";
import type { McpConnectorView } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { useToolkitName } from "@/hooks/agents/useToolkitName";
import { ConnectorMark } from "./ConnectorMark";

const CHIP_MARK_SIZE = 14;

interface ToolkitChipProps {
  toolkit: string;
  connector: McpConnectorView | undefined;
}

export const useToolkitLabel = (toolkit: string, connector: McpConnectorView | undefined) => {
  const catalogName = useToolkitName(connector === undefined ? toolkit : "");

  return connector?.name ?? catalogName;
};

export const ToolkitMark = ({ toolkit, connector, size }: ToolkitChipProps & { size: number }) =>
  connector === undefined ? (
    <ConnectorMark source="composio" toolkit={toolkit} size={size} />
  ) : (
    <ConnectorMark source="mcp" iconUrl={connector.iconUrl} size={size} />
  );

const ToolkitChip = ({ toolkit, connector }: ToolkitChipProps) => {
  const name = useToolkitLabel(toolkit, connector);

  return (
    <View className="min-w-0 flex-row items-center gap-1.5">
      <ToolkitMark toolkit={toolkit} connector={connector} size={CHIP_MARK_SIZE} />
      <Text numberOfLines={1} className="shrink text-footnote text-muted-foreground">
        {name}
      </Text>
    </View>
  );
};

export interface SearchConnectorFindingsProps {
  queries: readonly ToolSearchQueryView[];
  connectorOf: (toolkit: string) => McpConnectorView | undefined;
}

export const SearchConnectorFindings = ({ queries, connectorOf }: SearchConnectorFindingsProps) => (
  <View
    testID="searchConnectorFindings"
    className="overflow-hidden rounded-xl border border-border bg-muted/30"
  >
    {queries.map((query, position) => (
      <View
        key={query.index}
        className={cn("gap-1.5 px-3 py-2", position > 0 && "border-border border-t")}
      >
        <Text className="text-foreground/90 text-subhead">{query.useCase}</Text>
        {query.toolkits.length === 0 ? (
          <Text className="text-footnote text-muted-foreground">
            {m.agents_activity_tool_search_found_none()}
          </Text>
        ) : (
          <View
            accessibilityLabel={m.agents_activity_tool_search_found_label()}
            className="flex-row flex-wrap items-center gap-x-3 gap-y-1"
          >
            {query.toolkits.map((toolkit) => (
              <ToolkitChip key={toolkit} toolkit={toolkit} connector={connectorOf(toolkit)} />
            ))}
          </View>
        )}
      </View>
    ))}
  </View>
);
