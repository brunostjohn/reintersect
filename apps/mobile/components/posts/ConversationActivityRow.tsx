import type { ConversationEvent, TimelineLinks } from "@/components/posts/TimelineRow";
import { m } from "@reintersect/copy/messages";
import { sortPathRootId } from "@reintersect/database/ulid";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ConversationCallEvent } from "@/components/posts/ConversationCallEvent";
import { conversationTitle } from "@/components/posts/conversationText";
import { DecisionRevisionSheet } from "@/components/posts/DecisionRevisionSheet";
import { ReplySkeleton } from "@/components/posts/PostSkeletons";
import { ReplyCard } from "@/components/posts/ReplyCard";
import {
  TimelineActor,
  TimelineLink,
  TimelineRow,
  TimelineText,
} from "@/components/posts/TimelineRow";
import { useAgentNoun } from "@/hooks/useAgentNoun";

type MaybeEvent = ConversationEvent | undefined;
type ReplyAuthor = NonNullable<ConversationEvent["reply"]>["author"];

interface ConversationActivityRowProps {
  event: ConversationEvent;
  previousEvent?: ConversationEvent;
  nextEvent?: ConversationEvent;
  postId: string;
  teamId: string;
  replyId?: string;
  parentReplyId?: string;
  highlightCallId?: string;
  threadAuthors?: ReadonlyMap<string, ReplyAuthor>;
}

const isDecisionEvent = (event: MaybeEvent) =>
  event?.kind === "postResolved" || event?.kind === "postDecisionUpdated";

const isCallEvent = (event: MaybeEvent) =>
  event?.kind === "callStarted" ||
  event?.kind === "callEnded" ||
  event?.kind === "callMoved" ||
  event?.kind === "callTopic";

const isActivityEvent = (event: MaybeEvent) =>
  event?.kind === "postMentioned" ||
  event?.kind === "agentExecutionStarted" ||
  isDecisionEvent(event) ||
  isCallEvent(event);

interface EventProps extends TimelineLinks {
  event: ConversationEvent;
}

const MentionEvent = ({ event, ...links }: EventProps) => {
  const router = useRouter();
  const source = event.sourcePost;
  const title = source ? conversationTitle(source).text : m.mentions_post_unavailable_title();

  return (
    <TimelineRow event={event} {...links}>
      <TimelineActor event={event} />
      <TimelineText>{m.circles_event_mentioned_in().trim()}</TimelineText>
      {source ? (
        <TimelineLink
          role="link"
          label={title}
          emoji={source.team?.emoji ?? "#"}
          onPress={() =>
            router.push({
              pathname: "/conversation/[id]",
              params: {
                id: source.id,
                ...(event.sourceComment?.id && { replyId: event.sourceComment.id }),
              },
            })
          }
        />
      ) : (
        <TimelineText>{title}</TimelineText>
      )}
    </TimelineRow>
  );
};

interface DecisionEventProps extends EventProps {
  postId: string;
  teamId: string;
}

interface DecisionSelection {
  readonly eventId: string;
  readonly decisionId: string;
}

const DecisionEvent = ({ event, postId, teamId, ...links }: DecisionEventProps) => {
  const [selection, setSelection] = useState<DecisionSelection | null>(null);
  const selectedDecisionId = selection?.eventId === event.id ? selection.decisionId : null;
  const select = (decisionId: string | null) =>
    setSelection(decisionId === null ? null : { eventId: event.id, decisionId });
  const verb =
    event.kind === "postDecisionUpdated"
      ? m.circles_event_updated_decision()
      : m.circles_event_resolved_conversation();

  return (
    <>
      <TimelineRow event={event} {...links}>
        <TimelineActor event={event} fullName />
        {event.decisionId ? (
          <TimelineLink
            role="button"
            label={m.circles_event_view_decision()}
            text={verb}
            onPress={() => select(event.decisionId)}
          />
        ) : (
          <TimelineText>{verb}</TimelineText>
        )}
      </TimelineRow>
      {selectedDecisionId ? (
        <DecisionRevisionSheet
          decisionId={selectedDecisionId}
          postId={postId}
          teamId={teamId}
          onClose={() => setSelection(null)}
          onSelect={select}
        />
      ) : null}
    </>
  );
};

const AgentExecutionEvent = ({ event, ...links }: EventProps) => {
  const router = useRouter();
  const noun = useAgentNoun();
  const conversation = event.agentConversation;

  return (
    <TimelineRow event={event} {...links}>
      <TimelineActor event={event} />
      <TimelineText>{m.circles_event_agent_execution_started()}</TimelineText>
      {conversation ? (
        <TimelineLink
          role="link"
          label={noun.indefinite}
          onPress={() => router.push(`/agent/${conversation.id}`)}
        />
      ) : (
        <TimelineText>{noun.indefinite}</TimelineText>
      )}
    </TimelineRow>
  );
};

const replyBlockEdges = (event: ConversationEvent, nextEvent: MaybeEvent) => ({
  blockStart: event.reply?.repliesToId == null,
  blockEnd:
    nextEvent === undefined ||
    sortPathRootId(nextEvent.sortPath) !== sortPathRootId(event.sortPath),
});

export const ConversationActivityRow = ({
  event,
  previousEvent,
  nextEvent,
  postId,
  teamId,
  replyId,
  parentReplyId,
  highlightCallId,
  threadAuthors,
}: ConversationActivityRowProps) => {
  const links = {
    linksToNext: isActivityEvent(nextEvent),
    linksToPrevious: isActivityEvent(previousEvent),
  };

  if (event.kind === "reply") {
    if (!event.reply) return <ReplySkeleton />;
    return (
      <ReplyCard
        rowKey={event.id}
        reply={event.reply}
        threadAuthor={threadAuthors?.get(event.reply.repliesToId ?? event.reply.id)}
        highlighted={event.reply.id === replyId || event.reply.id === parentReplyId}
        {...replyBlockEdges(event, nextEvent)}
      />
    );
  }
  if (event.kind === "postMentioned") return <MentionEvent event={event} {...links} />;
  if (event.kind === "agentExecutionStarted") {
    return <AgentExecutionEvent event={event} {...links} />;
  }
  if (isDecisionEvent(event)) {
    return <DecisionEvent event={event} postId={postId} teamId={teamId} {...links} />;
  }
  if (isCallEvent(event)) {
    return (
      <ConversationCallEvent
        event={event}
        highlighted={highlightCallId !== undefined && event.call?.id === highlightCallId}
        {...links}
      />
    );
  }
  return null;
};
