import type { ConversationEvent, TimelineLinks } from "@/components/posts/TimelineRow";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { useRouter } from "expo-router";
import { Phone } from "lucide-react-native";
import { View } from "react-native";
import { mirrorFacts } from "@/components/calls/callMirror";
import { callFacts } from "@/components/calls/callPeople";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { externalAuthor } from "@/components/connect/externalAuthor";
import { Icon } from "@/components/native/Icon";
import {
  TimelineActor,
  TimelineLink,
  TimelineRow,
  TimelineText,
} from "@/components/posts/TimelineRow";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

const MOVED_FORMAT: Intl.DateTimeFormatOptions = {
  ...CLOCK_HOUR_OPTIONS,
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  month: "short",
  weekday: "short",
};

export interface ConversationCallEventProps extends TimelineLinks {
  event: ConversationEvent;
  highlighted?: boolean;
}

const summaryCallId = ({ call, callMirror }: ConversationEvent) => {
  if (call)
    return call.processingStatus === "ready" && call.recapDeletedAt === null ? call.id : null;

  return callMirror?.processingStatus === "ready" && callMirror.summary !== null
    ? callMirror.id
    : null;
};

const eventFacts = ({ call, callMirror }: ConversationEvent) => {
  if (call) return callFacts(call);

  return callMirror ? mirrorFacts(callMirror) : null;
};

interface CallEventActorProps {
  event: ConversationEvent;
}

const CallEventActor = ({ event }: CallEventActorProps) => {
  const author = event.actorMemberId
    ? undefined
    : Option.getOrUndefined(externalAuthor(event.actor));

  if (author === undefined) return <TimelineActor event={event} />;

  return (
    <TimelineText>
      {author.workspaceName
        ? m.connect_calls_person_workspace({ name: author.name, workspace: author.workspaceName })
        : author.name}
    </TimelineText>
  );
};

const CallEndedEvent = ({ event, ...row }: ConversationCallEventProps) => {
  const router = useRouter();
  const callsEnabled = useCallsEnabled();
  const recapId = callsEnabled ? summaryCallId(event) : null;
  const facts = eventFacts(event);

  return (
    <TimelineRow event={event} tall {...row}>
      {recapId === null ? (
        <TimelineText>{m.calls_recap_event_call_ended()}</TimelineText>
      ) : (
        <TimelineLink
          label={m.calls_recap_event_call_ended()}
          role="link"
          onPress={() =>
            router.push({
              pathname: "/call/[callId]/summary",
              params: { callId: recapId, source: "timeline" },
            })
          }
        />
      )}
      {facts === null ? null : <TimelineText>{`· ${facts}`}</TimelineText>}
    </TimelineRow>
  );
};

const CallTopicEvent = ({ event, linksToPrevious, linksToNext }: ConversationCallEventProps) => {
  const router = useRouter();
  const callsEnabled = useCallsEnabled();
  const { call } = event;
  const label = call?.title
    ? m.circle_chat_pane_call_topic_titled({ title: call.title })
    : m.circle_chat_pane_call_topic();
  const recapId = callsEnabled && call && call.postId !== null ? call.id : null;

  return (
    <TimelineRow event={event} tall linksToPrevious={linksToPrevious} linksToNext={linksToNext}>
      <View className="mr-1.5 size-4 items-center justify-center">
        <Icon icon={Phone} size={14} />
      </View>
      {recapId === null ? (
        <TimelineText>{label}</TimelineText>
      ) : (
        <TimelineLink
          label={label}
          role="link"
          onPress={() =>
            router.push({
              pathname: "/call/[callId]/summary",
              params: { callId: recapId, source: "timeline" },
            })
          }
        />
      )}
    </TimelineRow>
  );
};

export const ConversationCallEvent = (props: ConversationCallEventProps) => {
  const { event, ...row } = props;

  if (event.kind === "callStarted") {
    return (
      <TimelineRow event={event} tall {...row}>
        <CallEventActor event={event} />
        <TimelineText>{m.calls_recap_event_started_call()}</TimelineText>
      </TimelineRow>
    );
  }

  if (event.kind === "callMoved") {
    return (
      <TimelineRow event={event} tall {...row}>
        <CallEventActor event={event} />
        {event.callScheduledFor == null ? null : (
          <TimelineText>
            {m.calls_recap_event_moved_call({
              time: new Intl.DateTimeFormat(undefined, MOVED_FORMAT).format(event.callScheduledFor),
            })}
          </TimelineText>
        )}
      </TimelineRow>
    );
  }

  if (event.kind === "callTopic") return <CallTopicEvent {...props} />;

  return <CallEndedEvent {...props} />;
};
