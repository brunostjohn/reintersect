import type { ReactNode } from "react";
import type { NodeRendererProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Either, Option, Schema } from "effect";
import { Bot, Circle, CircleAlert, Square } from "lucide-react-native";
import { View } from "react-native";
import { type AgentBlockKind, decodeAgentBlockAttrs } from "#isomorphic/agentBlock/attrs.ts";
import { decodeIntegrationBlockAttrs } from "#isomorphic/integrationBlock/attrs.ts";
import { type PollAttrs, PollAttrsSchema } from "#isomorphic/poll/attrs.ts";
import { blockGapClass } from "./blockSpacing";
import { ContentCard } from "./card";
import { useTiptapContentOptions } from "./context";
import { ContentIcon } from "./symbol";

const AGENT_BLOCK_FALLBACKS = {
  run: m.editor_agent_block_run_fallback,
  decision: m.editor_agent_block_decision_fallback,
  chat: m.editor_agent_block_chat_fallback,
} satisfies Record<AgentBlockKind, () => string>;

export interface AgentBlockFallbackProps {
  kind: AgentBlockKind;
}

export const AgentBlockFallback = ({ kind }: AgentBlockFallbackProps) => (
  <ContentCard
    title={AGENT_BLOCK_FALLBACKS[kind]()}
    leading={<ContentIcon icon={Bot} size={20} />}
    followSurface
  />
);

export const AgentBlockNode = ({ node }: NodeRendererProps) => {
  const { renderAgentBlock } = useTiptapContentOptions();
  const attrs = Either.getOrUndefined(decodeAgentBlockAttrs(node.attrs));
  if (!attrs) return null;

  return renderAgentBlock ? renderAgentBlock(attrs) : <AgentBlockFallback kind={attrs.kind} />;
};

export interface PollFallbackProps {
  attrs: PollAttrs;
}

export const PollFallback = ({ attrs }: PollFallbackProps) => (
  <View className="my-1.5 gap-3 rounded-2xl bg-muted p-3.5">
    <View className="gap-0.5">
      <Text className="text-headline">
        {attrs.question || m.editor_poll_question_placeholder()}
      </Text>
      <Text className="text-footnote text-muted-foreground">
        {attrs.allowMultiple ? m.editor_poll_multiple_hint() : m.editor_poll_selection_hint()}
      </Text>
    </View>
    <View className="gap-2">
      {attrs.options.map((option) => (
        <View key={option.id} className="min-h-11 flex-row items-center gap-3">
          <ContentIcon icon={attrs.allowMultiple ? Square : Circle} size={20} tone="tertiary" />
          <Text className="min-w-0 flex-1">{option.label}</Text>
        </View>
      ))}
    </View>
  </View>
);

export const PollNode = ({ node }: NodeRendererProps) => {
  const { renderPoll } = useTiptapContentOptions();
  const attrs = Option.getOrUndefined(Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs));
  if (!attrs) return null;

  return renderPoll ? renderPoll(attrs) : <PollFallback attrs={attrs} />;
};

export interface IntegrationBlockFallbackProps {
  title: string;
  summary: string;
  notice?: string;
  footer?: ReactNode;
}

export const IntegrationBlockFallback = ({
  title,
  summary,
  notice,
  footer,
}: IntegrationBlockFallbackProps) => {
  const body = summary.trim() === title.trim() ? "" : summary.trim();

  return (
    <View className="min-w-0 rounded-xl border border-border/70">
      <View className="min-w-0 gap-3 px-4 pb-4 pt-3.5">
        <Text className="text-[15px] font-medium leading-5 text-foreground">{title}</Text>
        {body ? <Text className="text-sm leading-[21px] text-foreground">{body}</Text> : null}
        {notice ? (
          <View className="min-w-0 flex-row items-start gap-1.5">
            <View className="h-[17px] justify-center">
              <ContentIcon icon={CircleAlert} size={14} tone="secondary" />
            </View>
            <Text className="min-w-0 flex-1 text-xs leading-[17px] text-muted-foreground">
              {notice}
            </Text>
          </View>
        ) : null}
      </View>
      {footer ? (
        <View className="min-w-0 gap-2 border-t border-border/70 px-4 py-2.5">{footer}</View>
      ) : null}
    </View>
  );
};

export const IntegrationBlockNode = ({ node, parent }: NodeRendererProps) => {
  const { renderIntegrationBlock } = useTiptapContentOptions();
  const attrs = Either.getOrUndefined(decodeIntegrationBlockAttrs(node.attrs));
  if (!attrs) return null;

  return (
    <View key={attrs.blockId} className={blockGapClass(parent, node)}>
      {renderIntegrationBlock ? (
        renderIntegrationBlock(attrs)
      ) : (
        <IntegrationBlockFallback title={attrs.title} summary={attrs.summary} />
      )}
    </View>
  );
};
