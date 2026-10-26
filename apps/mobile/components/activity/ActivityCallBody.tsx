import type { CallCardState, CallDetail, CallNoun } from "@/components/calls/types";
import type { ActivityDetailBodyProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { CalendarClock } from "lucide-react-native";
import { useEffect, useState } from "react";
import { deriveCallCardState } from "@/components/calls/callCardState";
import { formatScheduledPhrase, formatStartsIn } from "@/components/calls/callFormat";
import { callFacts } from "@/components/calls/callPeople";
import { joinCall } from "@/components/calls/joinCall";
import { Icon } from "@/components/native/Icon";
import { ActivityCallSources } from "./ActivityCallSources";
import {
  ActivityDetailAction,
  ActivityDetailFact,
  ActivityDetailFrame,
  detailStatus,
} from "./ActivityDetailFrame";
import { recapHref } from "./activityHref";

const CLOCK_TICK_MS = 30_000;

const JOINABLE: ReadonlySet<CallCardState> = new Set(["live", "live_empty", "scheduled_joinable"]);

const ENDED_QUIETLY: ReadonlySet<CallCardState> = new Set([
  "ended_no_transcript",
  "ended_failed",
  "ended_recap_deleted",
]);

const handledLine = (card: CallCardState | null, noun: CallNoun) => {
  if (card === "hidden") return m.calls_not_joinable_cancelled({ noun });
  if (card === "ended_working") return m.activity_call_summary_pending();

  return card !== null && ENDED_QUIETLY.has(card) ? m.calls_not_joinable_ended({ noun }) : null;
};

const isScheduled = (card: CallCardState | null) =>
  card === "scheduled" || card === "scheduled_joinable";

interface StatementOptions {
  readonly call: CallDetail | undefined;
  readonly card: CallCardState | null;
  readonly now: number;
}

const statementOf = ({ call, card, now }: StatementOptions) => {
  if (card === "live" || card === "live_empty") return m.activity_call_live_statement();
  if (call?.scheduledFor && isScheduled(card)) return formatScheduledPhrase(call.scheduledFor, now);

  return call?.status === "ended" ? m.activity_call_ended({ facts: callFacts(call) }) : null;
};

interface CallActionsOptions {
  readonly card: CallCardState | null;
  readonly sendRecap: boolean;
  readonly join: (() => void) | null;
  readonly readRecap: () => void;
}

const callActions = ({ card, sendRecap, join, readRecap }: CallActionsOptions) => {
  if (card !== null && JOINABLE.has(card) && join !== null) {
    return (
      <ActivityDetailAction
        testID="activityCallJoin"
        primary
        label={m.calls_action_join()}
        onPress={join}
      />
    );
  }
  if (card !== "ended_summary") return null;
  if (sendRecap) {
    return (
      <>
        <ActivityDetailAction
          testID="activityCallSendRecap"
          primary
          label={m.activity_call_send_recap()}
          onPress={readRecap}
        />
        <ActivityDetailAction
          testID="activityCallReadRecap"
          label={m.activity_call_read_summary()}
          onPress={readRecap}
        />
      </>
    );
  }

  return (
    <ActivityDetailAction
      testID="activityCallReadRecap"
      primary
      label={m.activity_call_read_summary()}
      onPress={readRecap}
    />
  );
};

interface CallFactsProps {
  readonly startsAt: number | null;
  readonly now: number;
  readonly circle: ActivityDetailBodyProps["entry"]["circle"];
}

const CallFacts = ({ startsAt, now, circle }: CallFactsProps) => (
  <>
    {startsAt === null ? null : (
      <ActivityDetailFact lead={<Icon icon={CalendarClock} size={14} />}>
        {formatStartsIn(startsAt, now)}
      </ActivityDetailFact>
    )}
    {circle === null ? null : (
      <ActivityDetailFact lead={<Text className="text-[13px]">{circle.emoji}</Text>}>
        {circle.name}
      </ActivityDetailFact>
    )}
  </>
);

const useActivityCall = (entry: ActivityDetailBodyProps["entry"]) => {
  const [now, setNow] = useState(Date.now);
  const [found, details] = useQuery(queries.calls.byId({ callId: entry.subjectId }));
  const call = found !== undefined && found.id === entry.subjectId ? found : undefined;
  const card = call === undefined ? null : deriveCallCardState(call, now);
  const teamSlug = entry.circle?.slug;
  const postId = call?.postId ?? entry.postId;
  const place = teamSlug && postId ? { teamSlug, postId, callId: entry.subjectId } : null;
  const startsAt = call?.scheduledFor && isScheduled(card) ? call.scheduledFor : null;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);

    return () => clearInterval(timer);
  }, []);

  return { now, call, details, card, place, startsAt };
};

export const ActivityCallBody = ({ entry, onOpen, closeThen }: ActivityDetailBodyProps) => {
  const { now, call, details, card, place, startsAt } = useActivityCall(entry);
  const recap = recapHref(entry);
  const noun = entry.circle === null ? "call" : "meeting";

  const join =
    place === null ? null : () => closeThen(() => void joinCall({ ...place, source: "direct" }));
  const actions = callActions({
    card,
    sendRecap: entry.reason === "callRecapToSend",
    join,
    readRecap: () => onOpen(recap),
  });

  return (
    <ActivityDetailFrame
      kind="call"
      status={detailStatus(call !== undefined, details)}
      missing={m.activity_call_missing()}
      onRetry={details.type === "error" ? details.retry : undefined}
      statement={statementOf({ call, card, now })}
      context={card === "scheduled" ? m.calls_not_joinable_too_early({ noun }) : null}
      handled={handledLine(card, noun)}
      handledTone={card === "hidden" ? "declined" : "done"}
      actions={actions}
      facts={
        startsAt === null && entry.circle === null ? undefined : (
          <CallFacts startsAt={startsAt} now={now} circle={entry.circle} />
        )
      }
    >
      {call === undefined || card === null ? null : (
        <ActivityCallSources entry={entry} call={call} card={card} />
      )}
    </ActivityDetailFrame>
  );
};
