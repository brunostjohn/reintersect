import type { ConversationsEmptyKind } from "./conversationsFilters";
import { m } from "@reintersect/copy/messages";
import { ViewMessage } from "@/components/circleChat/views/shared/ViewMessage";
import { useAgentNoun } from "@/hooks/useAgentNoun";

type EmptyKind = ConversationsEmptyKind | "error";

interface EmptyCopy {
  readonly title: string;
  readonly body: string | null;
}

const COPY: Record<EmptyKind, (agent: string) => EmptyCopy> = {
  circle: () => ({
    title: m.circle_chat_views_conversations_empty_title(),
    body: m.circle_chat_views_conversations_empty_body(),
  }),
  needsMe: () => ({
    title: m.circle_chat_views_conversations_empty_needs_me(),
    body: m.circle_chat_views_conversations_empty_needs_me_body(),
  }),
  agentWorking: (agent) => ({
    title: m.circle_chat_views_conversations_empty_agent_working({ agent }),
    body: null,
  }),
  doneSince: () => ({ title: m.circle_chat_views_conversations_empty_done(), body: null }),
  filtered: () => ({
    title: m.circle_chat_views_conversations_empty_filtered(),
    body: m.circle_chat_views_conversations_empty_filtered_body(),
  }),
  error: () => ({ title: m.circle_chat_views_conversations_load_failed(), body: null }),
};

export interface ConversationsEmptyProps {
  kind: EmptyKind;
  onClearFilters?: () => void;
  onRetry?: () => void;
}

const actionFor = ({ kind, onClearFilters, onRetry }: ConversationsEmptyProps) => {
  if (kind === "filtered" && onClearFilters !== undefined) {
    return { label: m.circle_chat_views_conversations_clear_filters(), onPress: onClearFilters };
  }
  if (kind === "error" && onRetry !== undefined) {
    return { label: m.common_actions_try_again(), onPress: onRetry };
  }

  return undefined;
};

export const ConversationsEmpty = (props: ConversationsEmptyProps) => {
  const agentNoun = useAgentNoun();
  const copy = COPY[props.kind](agentNoun.lower);

  return (
    <ViewMessage
      testID={`conversationsEmpty-${props.kind}`}
      title={copy.title}
      body={copy.body}
      action={actionFor(props)}
    />
  );
};
