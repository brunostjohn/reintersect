import type {
  TranscriptReasoningItemPreview,
  TranscriptToolItemPreview,
} from "@reintersect/database/agentTranscript";
import type { AgentActivityPart } from "@/components/agents/AgentToolDetail";
import type { HarnessView, TurnChainItem } from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
import { Brain } from "lucide-react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { AgentHarnessStep } from "@/components/agents/AgentHarnessStep";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { AgentToolLazyRow } from "@/components/agents/AgentToolLazyRow";
import { AgentToolResult } from "@/components/agents/AgentToolResult";
import { useChainItemDetail } from "@/components/agents/useChainItemDetail";
import { itemDetailId } from "@/lib/agents/chainRows";

const decodeReasoningText = Schema.decodeUnknownOption(Schema.Struct({ text: Schema.String }));

interface ItemDetailOptions {
  conversationId: string;
  itemId: string;
}

const ReasoningDetail = (options: ItemDetailOptions) => {
  const detail = useChainItemDetail(options);

  if (detail.part === undefined && !detail.missing) return <AgentSpinner />;
  return Option.match(decodeReasoningText(detail.part), {
    onNone: () => null,
    onSome: ({ text }) => (text.trim() ? <AgentMarkdown content={text} tone="secondary" /> : null),
  });
};

interface AgentChainItemProps {
  conversationId: string;
  item: TurnChainItem;
  view?: HarnessView;
  live: boolean;
}

const reasoningBody = (
  { conversationId, item }: AgentChainItemProps,
  preview: TranscriptReasoningItemPreview,
) => {
  const local = item.local ? decodeReasoningText(item.part) : Option.none();

  if (Option.isSome(local))
    return local.value.text.trim() ? (
      <AgentMarkdown content={local.value.text} tone="secondary" />
    ) : null;
  if (preview.hasDetail)
    return <ReasoningDetail conversationId={conversationId} itemId={item.key} />;
  return preview.text ? <AgentMarkdown content={preview.text} tone="secondary" /> : null;
};

const toolRow = (props: AgentChainItemProps, preview: TranscriptToolItemPreview) => {
  const { conversationId, item, view, live } = props;
  const part = view?.kind === "coding" ? view.part : (item.part as AgentActivityPart);
  const itemId = itemDetailId(item);

  if (itemId === undefined) return <AgentToolResult part={part} conversationId={conversationId} />;
  return (
    <AgentToolLazyRow
      conversationId={conversationId}
      itemId={itemId}
      preview={view?.kind === "coding" ? view.part : preview}
      harness={view !== undefined}
      live={live}
    />
  );
};

export const AgentChainItem = (props: AgentChainItemProps) => {
  const { conversationId, item, view, live } = props;
  const { preview } = item;

  if ("hidden" in preview || view?.kind === "hidden") return null;
  if (preview.type === "reasoning")
    return (
      <AgentActivityRow icon={Brain} title={m.agents_activity_reasoning_reasoned()}>
        {reasoningBody(props, preview)}
      </AgentActivityRow>
    );
  if (view?.kind === "step")
    return (
      <AgentHarnessStep
        conversationId={conversationId}
        itemId={itemDetailId(item)}
        part={view.part}
        live={live}
      />
    );
  return toolRow(props, preview);
};
