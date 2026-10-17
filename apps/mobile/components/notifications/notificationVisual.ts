import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
import type { LucideIcon } from "lucide-react-native";
import { profileName } from "@reintersect/effect/clientUtils";
import { Option, pipe, Schema } from "effect";
import {
  AtSign,
  AudioLines,
  Bell,
  Blocks,
  Bot,
  CalendarClock,
  CalendarPlus,
  ChartBar,
  ClockAlert,
  Gavel,
  Hourglass,
  ListChecks,
  Mail,
  MessageCircle,
  MessageCircleReply,
  MessageSquare,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  Reply,
  Share2,
  Unplug,
  UserPlus,
} from "lucide-react-native";
import { facehashInitials } from "@/components/Facehash";

export type NotificationPersonKind = ActorIdentityKind;

export interface NotificationPerson {
  id: string;
  kind: NotificationPersonKind;
  name: string;
  initials: string;
  avatar: string | undefined;
}

interface NotificationVisualOptions {
  avatar: string | null;
  data: unknown;
}

const APP_STREAM_WORKFLOW = "app-stream-activity";
const REPLY_WORKFLOW = "new-post-activity";

const WORKFLOW_ICONS: Record<string, LucideIcon> = {
  "added-to-circle": UserPlus,
  "agent-conversation-initiated": Bot,
  "agent-conversation-shared": Share2,
  "agent-needs-attention": Bot,
  "agent-needs-attention-shared": Bot,
  "agent-task-outcome": Bot,
  "app-stream-activity": Blocks,
  "call-missed": PhoneMissed,
  "call-moved": CalendarClock,
  "call-nudge": Phone,
  "call-recap-send": Mail,
  "call-reminder": Phone,
  "call-ringing": PhoneIncoming,
  "call-scheduled": CalendarPlus,
  "call-started": Phone,
  "call-summary-ready": AudioLines,
  "chat-inline-reply": Reply,
  "connect-call-started": Phone,
  "connect-call-summary-ready": AudioLines,
  "connect-conversion-reminder": Hourglass,
  "conversation-loop-changes": ListChecks,
  "conversation-waiting-on-you": Hourglass,
  "counterpart-promise-overdue": ClockAlert,
  "new-circle-post": MessageCircle,
  "new-direct-message": MessageSquare,
  "new-post-activity": MessageCircleReply,
  "person-mentioned": AtSign,
  "poll-closed": ChartBar,
  "post-decided": Gavel,
  "workspace-integration-needs-reconnect": Unplug,
};

export const FALLBACK_ICON = Bell;

const MULTI_LINE_BODY_WORKFLOWS = new Set([
  "call-moved",
  "call-nudge",
  "call-reminder",
  "call-scheduled",
  "call-started",
  "call-summary-ready",
  "connect-call-started",
  "connect-call-summary-ready",
  "conversation-loop-changes",
]);

const TrimmedNonEmpty = Schema.String.pipe(Schema.filter((value) => value.trim().length > 0));
const OptionalName = Schema.optional(Schema.NullOr(Schema.String));
const ReplyAuthorKind: Schema.Schema<ActorIdentityKind> = Schema.Literal(
  "member",
  "app",
  "imported",
  "agent",
  "external",
);

const ReplyAuthorSchema = Schema.Struct({
  avatar: Schema.optional(Schema.NullOr(Schema.String)),
  firstName: OptionalName,
  id: TrimmedNonEmpty,
  kind: Schema.optional(ReplyAuthorKind),
  lastName: OptionalName,
});

const WorkflowDataSchema = Schema.Struct({
  replyAuthors: Schema.optional(Schema.Array(ReplyAuthorSchema)),
  workflow: TrimmedNonEmpty,
});

const ActorDataSchema = Schema.Struct({
  actor: Schema.Struct({ firstName: OptionalName, id: TrimmedNonEmpty, lastName: OptionalName }),
});

const AppStreamDataSchema = Schema.Struct({
  appStreamId: TrimmedNonEmpty,
  workflow: Schema.Literal(APP_STREAM_WORKFLOW),
});

const CircleDataSchema = Schema.Struct({
  circleEmoji: TrimmedNonEmpty,
  circleName: TrimmedNonEmpty,
});

const decodeWorkflowData = Schema.decodeUnknownOption(WorkflowDataSchema);
const decodeActorData = Schema.decodeUnknownOption(ActorDataSchema);
const decodeAppStreamData = Schema.decodeUnknownOption(AppStreamDataSchema);
const decodeCircleData = Schema.decodeUnknownOption(CircleDataSchema);

const presentText = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim().length === 0 ? undefined : value;

interface PersonSource {
  id: string;
  kind?: NotificationPersonKind;
  firstName?: string | null;
  lastName?: string | null;
  avatar?: string | null;
}

const toPerson = ({ avatar, firstName, id, kind, lastName }: PersonSource) => {
  const name = profileName({ firstName, lastName });

  return {
    avatar: presentText(avatar),
    id,
    initials: facehashInitials(name),
    kind: kind ?? "member",
    name,
  };
};

export const getNotificationVisual = ({ avatar, data }: NotificationVisualOptions) => {
  const workflowData = Option.getOrUndefined(decodeWorkflowData(data));
  const workflow = workflowData?.workflow;
  const replyAuthors =
    workflow === REPLY_WORKFLOW ? (workflowData?.replyAuthors ?? []).map(toPerson) : [];

  return {
    actor: pipe(
      decodeActorData(data),
      Option.map(({ actor }) => toPerson(actor)),
      Option.getOrUndefined,
    ),
    appStream: Option.isSome(decodeAppStreamData(data)),
    circle: Option.getOrUndefined(decodeCircleData(data)),
    multiLineBody: MULTI_LINE_BODY_WORKFLOWS.has(workflow ?? ""),
    notificationAvatar: presentText(avatar),
    replyAuthors,
    workflowIcon: WORKFLOW_ICONS[workflow ?? ""],
  };
};

export type NotificationVisual = ReturnType<typeof getNotificationVisual>;

export const showsAppIcon = ({ appStream, notificationAvatar, replyAuthors }: NotificationVisual) =>
  notificationAvatar === undefined &&
  (appStream ||
    (replyAuthors.length === 1 &&
      replyAuthors[0]?.kind === "app" &&
      replyAuthors[0].avatar === undefined));
