import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { ReactNode } from "react";
import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import type { ConnectorItem } from "@/lib/agents/types";
import { webSearchCallSources } from "@reintersect/background-jobs/ai";
import { Array, Option } from "effect";
import { useMemo } from "react";
import { View } from "react-native";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { ChainStep, useChainStepContinues } from "@/components/agents/chain/ChainRail";
import { useChainItemDetail } from "@/components/agents/useChainItemDetail";
import { connectorItemsOf, isWaitingConnectorStatus } from "@/lib/agents/connectorItems";
import { hasStoredOutput, partOutput } from "@/lib/agents/storedOutput";
import { ConnectorItemDetail, connectorItemHasDetail } from "./ConnectorItemDetail";
import { ConnectorItemStep } from "./ConnectorItemStep";
import { useConnectorProviders } from "./useConnectorProviders";

const NO_SOURCES: readonly WebSearchSource[] = [];

type DetailOf = (item: ConnectorItem, sources: readonly WebSearchSource[]) => ReactNode;

const settledItem = ({ status }: ConnectorItem) =>
  status !== "queued" && status !== "running" && !isWaitingConnectorStatus(status);

interface ExecuteItemListProps {
  items: readonly ConnectorItem[];
  part: unknown;
  conversationId: string | undefined;
  detailOf: DetailOf;
}

const ExecuteItemList = ({ items, part, conversationId, detailOf }: ExecuteItemListProps) => {
  const calls = useMemo(() => webSearchCallSources(part), [part]);
  const providerOf = useConnectorProviders(items);
  const continuesAfter = useChainStepContinues();

  return (
    <View testID="connectorExecuteItems" className="gap-2">
      {items.map((item, position) => {
        const sources = Option.match(
          Array.findFirst(calls, ({ index }) => index === item.index),
          { onNone: () => NO_SOURCES, onSome: (call) => call.sources },
        );

        return (
          <ChainStep key={item.index} continues={continuesAfter || position < items.length - 1}>
            <ConnectorItemStep
              item={item}
              provider={providerOf(item)}
              sources={sources}
              conversationId={conversationId}
              detail={settledItem(item) ? detailOf(item, sources) : undefined}
            />
          </ChainStep>
        );
      })}
    </View>
  );
};

interface ExecuteItemsProps extends Omit<ExecuteItemListProps, "items"> {
  fallback: ReactNode;
}

const ExecuteItems = ({ fallback, ...props }: ExecuteItemsProps) => {
  const items = useMemo(() => connectorItemsOf(props.part), [props.part]);

  return items.length === 0 ? fallback : <ExecuteItemList items={items} {...props} />;
};

export interface AgentConnectorExecuteProps {
  part: AgentActivityPart;
  conversationId: string | undefined;
  fallback: ReactNode;
}

export const AgentConnectorExecute = ({
  part,
  conversationId,
  fallback,
}: AgentConnectorExecuteProps) => (
  <ExecuteItems
    part={part}
    conversationId={conversationId}
    fallback={fallback}
    detailOf={(item, sources) =>
      connectorItemHasDetail(item, sources) ? (
        <ConnectorItemDetail
          item={item}
          sources={sources}
          conversationId={conversationId}
          itemId={undefined}
          partOutput={partOutput(part)}
          stored={hasStoredOutput(part)}
        />
      ) : undefined
    }
  />
);

interface LazyItemDetailProps {
  conversationId: string;
  itemId: string;
  index: number;
}

const LazyItemDetail = ({ conversationId, itemId, index }: LazyItemDetailProps) => {
  const detail = useChainItemDetail({ conversationId, itemId });
  const loaded = detail.part ?? detail.summary;
  const item = Array.findFirst(connectorItemsOf(loaded), (found) => found.index === index);
  const sources = Option.match(
    Array.findFirst(webSearchCallSources(loaded), (call) => call.index === index),
    { onNone: () => NO_SOURCES, onSome: (call) => call.sources },
  );
  const waiting = detail.summary !== undefined && !detail.failed;

  if (loaded === undefined) return detail.missing ? null : <AgentSpinner />;
  return (
    <>
      {Option.match(item, {
        onNone: () => null,
        onSome: (found) => (
          <ConnectorItemDetail
            item={found}
            sources={sources}
            conversationId={conversationId}
            itemId={itemId}
            partOutput={partOutput(loaded)}
            stored={hasStoredOutput(loaded)}
          />
        ),
      })}
      {waiting ? <AgentSpinner /> : null}
    </>
  );
};

export interface AgentConnectorExecuteLazyProps {
  preview: AgentActivityPart;
  conversationId: string;
  itemId: string;
  fallback: ReactNode;
}

const lazyDetailOf =
  (conversationId: string, itemId: string): DetailOf =>
  (item) => <LazyItemDetail conversationId={conversationId} itemId={itemId} index={item.index} />;

const PendingExecute = ({
  preview,
  conversationId,
  itemId,
  fallback,
}: AgentConnectorExecuteLazyProps) => {
  const detail = useChainItemDetail({ conversationId, itemId });

  return (
    <ExecuteItems
      part={detail.part ?? preview}
      conversationId={conversationId}
      fallback={fallback}
      detailOf={lazyDetailOf(conversationId, itemId)}
    />
  );
};

export const AgentConnectorExecuteLazy = (props: AgentConnectorExecuteLazyProps) =>
  props.preview.preliminary === true ? (
    <PendingExecute {...props} />
  ) : (
    <ExecuteItems
      part={props.preview}
      conversationId={props.conversationId}
      fallback={props.fallback}
      detailOf={lazyDetailOf(props.conversationId, props.itemId)}
    />
  );
