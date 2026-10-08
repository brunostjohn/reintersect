import type { AgentTranscriptEventProps } from "@/components/agents/types";
import { Option } from "effect";
import { AgentCompactionRow } from "@/components/agents/AgentCompactionRow";
import { AgentExecuteKickoff } from "@/components/agents/AgentExecuteKickoff";
import { AgentTranscriptUserEvent } from "@/components/agents/AgentTranscriptUserEvent";
import { kickoffStartedWith, toExecuteKickoff } from "@/lib/agents/executeKickoff";

export const AgentTranscriptEvent = ({
  event,
  turn,
  nextReply,
  onLayout,
}: AgentTranscriptEventProps) => {
  const { userMessage, systemEvent } = event;

  if (userMessage)
    return (
      <AgentTranscriptUserEvent
        event={event}
        userMessage={userMessage}
        turn={turn}
        onLayout={onLayout}
      />
    );
  if (systemEvent?.kind === "compaction")
    return (
      <AgentCompactionRow
        data={systemEvent.data}
        createdAt={systemEvent.createdAt}
        working={turn.isGenerating}
      />
    );
  return Option.match(toExecuteKickoff(systemEvent), {
    onNone: () => null,
    onSome: (kickoff) => (
      <AgentExecuteKickoff
        kickoff={kickoff}
        requester={systemEvent?.actor ?? null}
        startedWith={kickoffStartedWith({
          kickoff,
          conversationType: turn.conversationType,
          firstReply: nextReply,
        })}
        viewerId={turn.myMemberId}
      />
    ),
  });
};
