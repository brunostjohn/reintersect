import type { CodeBlock, StoredConnectorCall, StoredOutputView } from "@/lib/agents/storedOutput";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { CircleCheck, TriangleAlert } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { MarkdownCodeBlock } from "@/components/agents/markdown/MarkdownCodeBlock";
import { Icon } from "@/components/native/Icon";
import { storedOutputOf } from "@/lib/agents/storedOutput";

const CODE_DISPLAY_LIMIT = 32_000;

const ELLIPSIS_LINE = "\n…";

const MCP_TOOL_KEY = /^mcp_.+?__(.+)$/u;

const toolTitleOf = (toolSlug: string) =>
  MCP_TOOL_KEY.exec(toolSlug)?.[1]?.replace(/[_-]+/gu, " ") ?? toolSlug;

const callTitle = ({ toolSlug, connectorName, index }: StoredConnectorCall) => {
  if (toolSlug === undefined)
    return connectorName ?? m.agents_activity_stored_output_call({ position: index + 1 });

  return connectorName === undefined
    ? toolTitleOf(toolSlug)
    : `${connectorName} · ${toolTitleOf(toolSlug)}`;
};

const ConnectorCall = ({ call }: { call: StoredConnectorCall }) => (
  <View className="flex-row gap-2 px-3 py-2">
    <View
      accessible
      accessibilityLabel={
        call.successful
          ? m.agents_activity_stored_output_call_worked()
          : m.agents_activity_stored_output_call_failed()
      }
      className="h-5 justify-center"
    >
      <Icon
        icon={call.successful ? CircleCheck : TriangleAlert}
        size={14}
        tone={call.successful ? "secondary" : "destructive"}
      />
    </View>
    <View className="min-w-0 flex-1 gap-0.5">
      <View className="flex-row items-baseline gap-2">
        <Text numberOfLines={1} className="shrink text-footnote text-foreground">
          {callTitle(call)}
        </Text>
        {call.itemCount === undefined ? null : (
          <Text className="text-footnote text-muted-foreground tabular-nums">
            {m.agents_activity_stored_output_items({ count: call.itemCount })}
          </Text>
        )}
      </View>
      {call.error ? (
        <Text className="font-[Menlo] text-caption1 text-muted-foreground">{call.error}</Text>
      ) : null}
      {!call.error && call.preview ? (
        <Text
          numberOfLines={3}
          className="font-[Menlo] text-[11px] text-muted-foreground leading-4"
        >
          {call.preview}
        </Text>
      ) : null}
    </View>
  </View>
);

export const AgentCodeOutput = ({ block }: { block: CodeBlock }) => {
  const truncated = block.content.length > CODE_DISPLAY_LIMIT;

  return (
    <MarkdownCodeBlock
      language={truncated ? "plaintext" : block.language}
      code={
        truncated ? `${block.content.slice(0, CODE_DISPLAY_LIMIT)}${ELLIPSIS_LINE}` : block.content
      }
    />
  );
};

const StoredSummary = ({ view }: { view: StoredOutputView }) => {
  if (view.kind === "preview")
    return <AgentCodeOutput block={{ language: "plaintext", content: view.preview }} />;
  if (!view.error && view.calls.length === 0) return null;

  return (
    <View className="overflow-hidden rounded-xl border border-border bg-muted/30">
      {view.error ? (
        <Text className="px-3 py-2 font-[Menlo] text-caption1 text-muted-foreground">
          {view.error}
        </Text>
      ) : null}
      {view.calls.map((call) => (
        <ConnectorCall key={call.index} call={call} />
      ))}
    </View>
  );
};

interface AgentStoredOutputProps {
  output: unknown;
  failed: boolean;
  onRetry: () => void;
}

export const AgentStoredOutput = ({ output, failed, onRetry }: AgentStoredOutputProps) => (
  <View className="gap-2">
    {Option.match(storedOutputOf(output), {
      onNone: () => null,
      onSome: (view) => <StoredSummary view={view} />,
    })}
    {failed ? (
      <View accessibilityRole="alert" className="flex-row flex-wrap items-center gap-x-2">
        <Icon icon={TriangleAlert} size={14} tone="destructive" />
        <Text className="text-footnote text-muted-foreground">
          {m.agents_activity_stored_output_failed()}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onRetry}
          className="active:opacity-60"
        >
          <Text className="text-footnote text-foreground underline">
            {m.common_actions_try_again()}
          </Text>
        </Pressable>
      </View>
    ) : (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={m.agents_activity_stored_output_loading()}
      >
        <AgentSpinner />
      </View>
    )}
  </View>
);
