import type { ConnectorExecuteTruncation } from "@reintersect/database/agentTranscript";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Option } from "effect";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AgentCodeOutput } from "@/components/agents/AgentStoredOutput";
import { loadStoredOutput } from "@/components/agents/useChainItemDetail";
import { truncatedFullOutput } from "@/lib/agents/connectorItems";
import { codeBlockOf } from "@/lib/agents/storedOutput";
import { eq } from "@/lib/effect/client";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

export interface ConnectorTruncatedOutputProps {
  conversationId: string;
  itemId: string | undefined;
  truncated: ConnectorExecuteTruncation;
  partOutput: unknown;
}

interface LoadableTruncatedOutputProps extends Omit<ConnectorTruncatedOutputProps, "truncated"> {
  fullOutputId: string;
}

const storedOutputOptions = (conversationId: string, itemId: string) =>
  eq.queryOptions({
    queryKey: ["agents", "itemOutput", conversationId, itemId],
    queryFn: () => loadStoredOutput({ conversationId, itemId }),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

const TruncatedNote = ({ children }: { children?: ReactNode }) => (
  <View testID="connectorTruncatedOutput" className="flex-row flex-wrap items-center gap-x-2">
    <Text className="text-footnote text-muted-foreground">
      {m.agents_activity_connector_item_truncated()}
    </Text>
    {children}
  </View>
);

const LoadableTruncatedOutput = ({
  conversationId,
  itemId,
  fullOutputId,
  partOutput,
}: LoadableTruncatedOutputProps) => {
  const queryClient = useQueryClient();
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);
  const inline = truncatedFullOutput(partOutput, fullOutputId);
  const stored = useQuery({
    ...storedOutputOptions(conversationId, itemId ?? ""),
    enabled: false,
  });
  const full = Option.orElse(inline, () =>
    Option.flatMap(Option.fromNullable(stored.data), (output) =>
      truncatedFullOutput(output, fullOutputId),
    ),
  );
  const block = shown ? Option.getOrUndefined(Option.flatMap(full, codeBlockOf)) : undefined;
  const missing = stored.data !== undefined && Option.isNone(full);
  const loadable = Option.isSome(inline) || (itemId !== undefined && !missing);

  const show = () => {
    if (loading) return;
    haptics.tap();
    if (Option.isSome(full) || itemId === undefined) {
      setShown(true);
      return;
    }
    setLoading(true);
    void queryClient
      .fetchQuery(storedOutputOptions(conversationId, itemId))
      .then(() => setShown(true))
      .catch(() =>
        showToast({ kind: "error", title: m.mobile_agent_connector_full_output_failed() }),
      )
      .finally(() => setLoading(false));
  };

  if (block !== undefined) return <AgentCodeOutput block={block} />;
  return (
    <TruncatedNote>
      {loadable ? (
        <Pressable
          testID="connectorShowFullOutput"
          accessibilityRole="button"
          accessibilityState={{ disabled: loading, busy: loading }}
          disabled={loading}
          hitSlop={8}
          onPress={show}
          className="active:opacity-60"
        >
          <Text className="text-footnote text-foreground underline">
            {loading
              ? m.agents_activity_stored_output_loading()
              : m.agents_activity_connector_item_show_full_output()}
          </Text>
        </Pressable>
      ) : null}
    </TruncatedNote>
  );
};

export const ConnectorTruncatedOutput = ({ truncated, ...props }: ConnectorTruncatedOutputProps) =>
  truncated.fullOutputId === undefined ? (
    <TruncatedNote />
  ) : (
    <LoadableTruncatedOutput {...props} fullOutputId={truncated.fullOutputId} />
  );
