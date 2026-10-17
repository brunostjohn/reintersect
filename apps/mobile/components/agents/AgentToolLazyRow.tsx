import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import { Option } from "effect";
import { View } from "react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { AgentCodeOutput, AgentStoredOutput } from "@/components/agents/AgentStoredOutput";
import { useAgentToolDetail } from "@/components/agents/AgentToolDetail";
import { ACTIVITY_ICONS } from "@/components/agents/activityIcons";
import {
  activityIcon,
  activityTitle,
  isConnectorExecuteTool,
  toolPartName,
} from "@/components/agents/agentActivityMeta";
import { AgentConnectorExecuteLazy } from "@/components/agents/connectors/AgentConnectorExecute";
import { useChainItemDetail } from "@/components/agents/useChainItemDetail";
import { codingActivity } from "@/lib/agents/codingLabels";
import { harnessView } from "@/lib/agents/harnessItems";
import { codeBlockOf, partOutput } from "@/lib/agents/storedOutput";

interface ToolDetailOptions {
  conversationId: string;
  itemId: string;
  harness: boolean;
  live: boolean;
}

const projected = (
  part: unknown,
  { harness, live }: Pick<ToolDetailOptions, "harness" | "live">,
) =>
  harness
    ? Option.getOrElse(
        Option.flatMap(harnessView(part, { live }), (view) =>
          view.kind === "coding" ? Option.some(view.part) : Option.none(),
        ),
        () => part as AgentActivityPart,
      )
    : (part as AgentActivityPart);

const LoadedToolDetail = ({ part, stored }: { part: AgentActivityPart; stored: boolean }) => {
  const detail = useAgentToolDetail(part);
  const fullOutput =
    stored && isConnectorExecuteTool(toolPartName(part)) ? codeBlockOf(part.output) : Option.none();

  return (
    <>
      {detail}
      {Option.match(fullOutput, {
        onNone: () => null,
        onSome: (block) => <AgentCodeOutput block={block} />,
      })}
    </>
  );
};

const ToolDetail = ({ harness, live, ...options }: ToolDetailOptions) => {
  const detail = useChainItemDetail(options);

  if (detail.summary !== undefined)
    return (
      <AgentStoredOutput
        output={partOutput(detail.summary)}
        failed={detail.failed}
        onRetry={detail.retry}
      />
    );
  if (detail.part === undefined) return detail.missing ? null : <AgentSpinner />;
  return (
    <View className="gap-2">
      <LoadedToolDetail part={projected(detail.part, { harness, live })} stored={detail.restored} />
    </View>
  );
};

interface AgentToolLazyRowProps extends ToolDetailOptions {
  preview: AgentActivityPart;
}

const LazyToolRow = ({ preview, ...options }: AgentToolLazyRowProps) => {
  const name = toolPartName(preview);
  const coding = codingActivity(preview);
  const detail = <ToolDetail {...options} />;

  return coding === undefined ? (
    <AgentActivityRow
      icon={activityIcon(name, preview.state)}
      title={activityTitle({
        name,
        input: preview.input,
        output: preview.output,
        state: preview.state,
      })}
      failed={preview.state === "output-error"}
    >
      {detail}
    </AgentActivityRow>
  ) : (
    <AgentActivityRow
      icon={ACTIVITY_ICONS[coding.icon]}
      title={coding.label}
      parts={coding.parts}
      failed={coding.icon === "alert"}
    >
      {detail}
    </AgentActivityRow>
  );
};

export const AgentToolLazyRow = (props: AgentToolLazyRowProps) =>
  isConnectorExecuteTool(toolPartName(props.preview)) ? (
    <AgentConnectorExecuteLazy
      preview={props.preview}
      conversationId={props.conversationId}
      itemId={props.itemId}
      fallback={<LazyToolRow {...props} />}
    />
  ) : (
    <LazyToolRow {...props} />
  );
