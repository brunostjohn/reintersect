import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { ConnectorItem } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { Pressable, View } from "react-native";
import { safeAgentLink, useOpenAgentLink } from "@/components/agents/AgentLink";
import { AgentCodeOutput } from "@/components/agents/AgentStoredOutput";
import { codeBlockOf } from "@/lib/agents/storedOutput";
import { ConnectorTruncatedOutput } from "./ConnectorTruncatedOutput";

export interface ConnectorItemDetailProps {
  item: ConnectorItem;
  sources: readonly WebSearchSource[];
  conversationId: string | undefined;
  itemId: string | undefined;
  partOutput: unknown;
  stored: boolean;
}

export const connectorItemHasDetail = (item: ConnectorItem, sources: readonly WebSearchSource[]) =>
  item.error !== undefined ||
  sources.length > 0 ||
  item.result !== undefined ||
  item.preview !== undefined ||
  item.truncated !== undefined;

const SourceLink = ({ source }: { source: WebSearchSource }) => {
  const openLink = useOpenAgentLink();
  const safe = safeAgentLink(source.url);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ disabled: !safe }}
      onPress={safe ? () => openLink(safe) : undefined}
      className="min-h-11 justify-center rounded-xl bg-muted px-3 py-2.5 active:opacity-60"
    >
      <Text numberOfLines={2} className="font-medium text-foreground text-subhead">
        {source.title ?? source.hostname}
      </Text>
      <Text numberOfLines={1} className="text-footnote text-muted-foreground">
        {source.hostname}
      </Text>
    </Pressable>
  );
};

export const ConnectorItemDetail = ({
  item,
  sources,
  conversationId,
  itemId,
  partOutput,
  stored,
}: ConnectorItemDetailProps) => {
  const block = stored || sources.length > 0 ? Option.none() : codeBlockOf(item.result);

  return (
    <View className="gap-2">
      {item.error === undefined ? null : (
        <Text className="font-[Menlo] text-caption1 text-muted-foreground">{item.error}</Text>
      )}
      {sources.map((source) => (
        <SourceLink key={source.url} source={source} />
      ))}
      {Option.match(block, {
        onNone: () =>
          item.preview === undefined ? null : (
            <View className="gap-1">
              {item.itemCount === undefined ? null : (
                <Text className="text-footnote text-muted-foreground tabular-nums">
                  {m.agents_activity_stored_output_items({ count: item.itemCount })}
                </Text>
              )}
              <Text
                numberOfLines={3}
                className="font-[Menlo] text-[11px] text-muted-foreground leading-4"
              >
                {item.preview}
              </Text>
            </View>
          ),
        onSome: (code) => <AgentCodeOutput block={code} />,
      })}
      {item.truncated === undefined || conversationId === undefined ? null : (
        <ConnectorTruncatedOutput
          conversationId={conversationId}
          itemId={itemId}
          truncated={item.truncated}
          partOutput={partOutput}
        />
      )}
    </View>
  );
};
