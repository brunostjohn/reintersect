import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { QueryResultType } from "@reintersect/database/zero";
import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { AgentBlockFallback, ContentCard } from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { useRouter } from "expo-router";
import { useRunWaitsOnMember } from "@/components/agents/useRunWaitsOnMember";
import { Blobatar } from "@/components/Blobatar";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { runAwaitsAnswer } from "@/lib/agents/runWaiting";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";
import { AgentBlockNotice } from "./AgentBlockNotice";
import { AgentDecisionBlock } from "./AgentDecisionBlock";

type ExecutionPreview = NonNullable<QueryResultType<typeof queries.ai.executionPreview>>;

interface AgentBlockBodyProps {
  id: string;
}

const messageOf = (run: ExecutionPreview | undefined) =>
  run?.assistantMessages[0]?.message as unknown as AgentUIMessage | undefined;

const runStatus = (run: ExecutionPreview, waitsOnMember: boolean) => {
  const turn = conversationTurnState(run);

  if (waitsOnMember) return { label: m.circles_run_needs_answer(), failed: false };
  if (turn.ongoingStreamId) return { label: m.common_status_running(), failed: false };
  if (isGenerationActive(turn, Date.now()))
    return { label: m.circles_run_starting(), failed: false };
  if (turn.hasError) return { label: m.common_status_failed(), failed: true };
  if (runAwaitsAnswer(messageOf(run)))
    return { label: m.circles_run_needs_answer(), failed: false };
  return { label: m.mobile_conversation_agent_run_finished(), failed: false };
};

const AgentRunBlock = ({ id }: AgentBlockBodyProps) => {
  const router = useRouter();
  const noun = useAgentNoun();
  const [run, details] = useQuery(queries.ai.executionPreview({ id }));
  const waitsOnMember = useRunWaitsOnMember({ conversationId: id, message: messageOf(run) });

  if (!run && details.type === "error") {
    return (
      <AgentBlockNotice
        reason="error"
        title={m.editor_agent_block_run_fallback()}
        subtitle={m.circles_agent_run_block_error()}
      />
    );
  }
  if (!run && details.type === "complete") {
    return (
      <AgentBlockNotice
        reason="unavailable"
        title={m.circles_agent_run_block_unavailable({ noun: noun.lower })}
      />
    );
  }
  if (!run) return <AgentBlockFallback kind="run" />;

  const status = runStatus(run, waitsOnMember);

  return (
    <ContentCard
      title={run.title ?? noun.title}
      subtitle={status.label}
      subtitleClassName={status.failed ? "text-destructive" : undefined}
      leading={<Blobatar id={run.id} size={28} />}
      accessibilityRole="link"
      onPress={() => router.push(`/agent/${run.id}`)}
      followSurface
    />
  );
};

const AgentChatBlock = ({ id }: AgentBlockBodyProps) => {
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const [card, details] = useQuery(queries.ai.chatCard({ id }));

  if (!card && details.type === "error") {
    return (
      <AgentBlockNotice
        reason="error"
        title={m.editor_agent_block_chat_fallback()}
        subtitle={m.circles_agent_chat_block_error()}
      />
    );
  }
  if (!card && details.type === "complete") {
    return (
      <AgentBlockNotice
        reason="unavailable"
        title={m.circles_agent_chat_block_unavailable_title()}
        subtitle={m.circles_agent_chat_block_unavailable_detail()}
      />
    );
  }
  if (!card) return <AgentBlockFallback kind="chat" />;

  const starterUser = card.member?.user;
  const starterName = starterUser
    ? starterUser.firstName?.trim() || memberDisplayName(starterUser)
    : m.circles_former_member();
  const starter =
    card.memberId === myMemberId ? m.circles_agent_chat_block_starter_you() : starterName;
  const turn = conversationTurnState(card);

  return (
    <ContentCard
      title={card.title?.trim() || m.common_labels_untitled_conversation()}
      subtitle={
        isGenerationActive(turn, Date.now())
          ? m.circles_agent_chat_block_replying()
          : m.circles_agent_chat_block_meta({ name: starter, count: turn.messageCount })
      }
      leading={<Blobatar id={card.id} size={28} />}
      accessibilityRole="link"
      onPress={() => router.push(`/agent/${card.id}`)}
      followSurface
    />
  );
};

export interface AgentBlockCardProps {
  attrs: AgentBlockAttrs;
}

export const AgentBlockCard = ({ attrs }: AgentBlockCardProps) => {
  if (attrs.kind === "chat") return <AgentChatBlock id={attrs.id} />;
  if (attrs.kind === "decision") return <AgentDecisionBlock id={attrs.id} />;
  return <AgentRunBlock id={attrs.id} />;
};
