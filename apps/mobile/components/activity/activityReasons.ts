import type {
  ActivityReason,
  ActivitySnoozePreset,
  ActivitySubjectKind,
  ActivityVerb,
} from "@reintersect/effect/schema";
import type { LucideIcon } from "lucide-react-native";
import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/database/circleAgent";
import {
  ArrowRightToLine,
  AtSign,
  AudioLines,
  Bell,
  Blocks,
  BookOpenText,
  Bot,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CornerUpLeft,
  FolderInput,
  Gavel,
  GitPullRequest,
  Hourglass,
  KeyRound,
  MessageCircleQuestion,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  PackageCheck,
  PenLine,
  Phone,
  PhoneMissed,
  SearchX,
  Send,
  Share2,
  ShieldQuestion,
  Unplug,
  UserPlus,
  UsersRound,
} from "lucide-react-native";
import { agentKindName } from "@/lib/agents/agentKind";

export type ReasonTone = "waiting" | "settled" | "failed" | "quiet";

export interface ReasonGlyph {
  readonly icon: LucideIcon;
  readonly tone: ReasonTone;
}

export const REASON_GLYPHS: Readonly<Record<ActivityReason, ReasonGlyph>> = {
  waitingOnYou: { icon: Hourglass, tone: "waiting" },
  mentioned: { icon: AtSign, tone: "quiet" },
  repliedToYou: { icon: CornerUpLeft, tone: "quiet" },
  agreed: { icon: UsersRound, tone: "quiet" },
  decided: { icon: Gavel, tone: "settled" },
  decisionReview: { icon: Gavel, tone: "waiting" },
  inConversation: { icon: MessagesSquare, tone: "quiet" },
  followingCircle: { icon: Bell, tone: "quiet" },
  addedToCircle: { icon: UserPlus, tone: "quiet" },
  agentNeedsInput: { icon: Bot, tone: "waiting" },
  agentFinished: { icon: Bot, tone: "quiet" },
  agentApproval: { icon: ShieldQuestion, tone: "waiting" },
  agentQuestion: { icon: MessageCircleQuestion, tone: "waiting" },
  agentChanges: { icon: GitPullRequest, tone: "quiet" },
  agentDone: { icon: CircleCheck, tone: "quiet" },
  agentFailed: { icon: CircleAlert, tone: "failed" },
  agentStarted: { icon: MessageSquarePlus, tone: "quiet" },
  agentShared: { icon: Share2, tone: "quiet" },
  agentAnswered: { icon: Bot, tone: "quiet" },
  movedFromDm: { icon: ArrowRightToLine, tone: "quiet" },
  callSoon: { icon: Phone, tone: "quiet" },
  callLive: { icon: Phone, tone: "waiting" },
  callSummary: { icon: AudioLines, tone: "quiet" },
  callRecapToSend: { icon: Send, tone: "waiting" },
  callScheduled: { icon: CalendarClock, tone: "quiet" },
  callMoved: { icon: CalendarClock, tone: "quiet" },
  callMissed: { icon: PhoneMissed, tone: "waiting" },
  direct: { icon: MessageSquare, tone: "quiet" },
  appActivity: { icon: Blocks, tone: "quiet" },
  appPublishRequested: { icon: PackageCheck, tone: "waiting" },
  appAssigned: { icon: Blocks, tone: "quiet" },
  integrationLost: { icon: Unplug, tone: "waiting" },
  modelAccountLapsed: { icon: KeyRound, tone: "waiting" },
  promiseDue: { icon: CalendarClock, tone: "waiting" },
  promiseOverdue: { icon: CalendarClock, tone: "waiting" },
  promiseTheirs: { icon: CalendarClock, tone: "quiet" },
  moveRequested: { icon: FolderInput, tone: "waiting" },
  followUp: { icon: Hourglass, tone: "quiet" },
  storyUpdated: { icon: PenLine, tone: "quiet" },
  storyWritten: { icon: BookOpenText, tone: "quiet" },
  storyNotFound: { icon: SearchX, tone: "quiet" },
  storyWriteFailed: { icon: CircleAlert, tone: "failed" },
};

export const SUBJECT_ICONS: Readonly<Record<ActivitySubjectKind, LucideIcon>> = {
  conversation: MessagesSquare,
  chatMessage: MessagesSquare,
  dm: MessageSquare,
  agentChat: Bot,
  call: Phone,
  decision: Gavel,
  promise: CalendarClock,
  integration: Unplug,
  appStream: Blocks,
  moveRequest: FolderInput,
  circle: UsersRound,
  appPublishRequest: PackageCheck,
  modelAccount: KeyRound,
  story: BookOpenText,
};

export const reasonTone = (reason: ActivityReason | undefined) => {
  const tone = reason === undefined ? "quiet" : REASON_GLYPHS[reason].tone;

  return tone === "quiet" ? undefined : tone;
};

interface NamedReason {
  readonly named: (inputs: { name: string }) => string;
  readonly unnamed: () => string;
}

const NAMED: Readonly<Partial<Record<ActivityReason, NamedReason>>> = {
  waitingOnYou: {
    named: m.activity_reason_waiting_on_you,
    unnamed: m.activity_reason_waiting_on_you_unattributed,
  },
  mentioned: {
    named: m.activity_reason_mentioned,
    unnamed: m.activity_reason_mentioned_unattributed,
  },
  repliedToYou: {
    named: m.activity_reason_replied_to_you,
    unnamed: m.activity_reason_replied_to_you_unattributed,
  },
  decided: { named: m.activity_reason_decided, unnamed: m.activity_reason_decided_unattributed },
  agentStarted: {
    named: m.activity_reason_agent_started,
    unnamed: m.activity_reason_agent_started_unattributed,
  },
  agentShared: {
    named: m.activity_reason_agent_shared,
    unnamed: m.activity_reason_agent_shared_unattributed,
  },
  callMissed: {
    named: m.activity_reason_call_missed,
    unnamed: m.activity_reason_call_missed_unattributed,
  },
  direct: { named: m.activity_reason_direct, unnamed: m.activity_reason_direct_unattributed },
  promiseTheirs: {
    named: m.activity_reason_promise_theirs,
    unnamed: m.activity_reason_promise_theirs_unattributed,
  },
  addedToCircle: {
    named: m.activity_reason_added_to_circle,
    unnamed: m.activity_reason_added_to_circle_unattributed,
  },
  appPublishRequested: {
    named: m.activity_reason_app_publish_requested,
    unnamed: m.activity_reason_app_publish_requested_unattributed,
  },
  moveRequested: {
    named: m.activity_reason_move_requested,
    unnamed: m.activity_reason_move_requested_unattributed,
  },
  followUp: {
    named: m.activity_reason_follow_up,
    unnamed: m.activity_reason_follow_up_unattributed,
  },
  movedFromDm: {
    named: m.activity_reason_moved_from_dm,
    unnamed: m.activity_reason_moved_from_dm_unattributed,
  },
};

const PLAIN: Readonly<Record<ActivityReason, () => string>> = {
  waitingOnYou: m.activity_reason_waiting_on_you_unattributed,
  mentioned: m.activity_reason_mentioned_unattributed,
  repliedToYou: m.activity_reason_replied_to_you_unattributed,
  agreed: m.activity_reason_agreed,
  decided: m.activity_reason_decided_unattributed,
  decisionReview: m.activity_reason_decision_review,
  inConversation: m.activity_reason_in_conversation,
  followingCircle: m.activity_reason_following_circle,
  addedToCircle: m.activity_reason_added_to_circle_unattributed,
  agentNeedsInput: () => m.activity_reason_agent_needs_input({ agent: m.activity_agent_yours() }),
  agentFinished: () => m.activity_reason_agent_finished({ agent: m.activity_agent_yours() }),
  agentApproval: () => m.activity_reason_agent_approval({ agent: m.activity_agent_yours() }),
  agentQuestion: () => m.activity_reason_agent_question({ agent: m.activity_agent_yours() }),
  agentChanges: () => m.activity_reason_agent_changes({ agent: m.activity_agent_yours() }),
  agentDone: () => m.activity_reason_agent_finished({ agent: m.activity_agent_yours() }),
  agentFailed: () => m.activity_reason_agent_failed({ agent: m.activity_agent_yours() }),
  agentStarted: m.activity_reason_agent_started_unattributed,
  agentShared: m.activity_reason_agent_shared_unattributed,
  agentAnswered: m.activity_reason_agent_answered,
  movedFromDm: m.activity_reason_moved_from_dm_unattributed,
  callSoon: m.activity_reason_call_soon,
  callLive: m.activity_reason_call_live,
  callSummary: m.activity_reason_call_summary,
  callRecapToSend: m.activity_reason_call_recap_to_send,
  callScheduled: m.activity_reason_call_scheduled,
  callMoved: m.activity_reason_call_moved,
  callMissed: m.activity_reason_call_missed_unattributed,
  direct: m.activity_reason_direct_unattributed,
  appActivity: m.activity_reason_app_activity,
  appPublishRequested: m.activity_reason_app_publish_requested_unattributed,
  appAssigned: m.activity_reason_app_assigned,
  integrationLost: m.activity_reason_integration_lost,
  modelAccountLapsed: m.activity_reason_model_account_lapsed,
  promiseDue: m.activity_reason_promise_due,
  promiseOverdue: m.activity_reason_promise_overdue,
  promiseTheirs: m.activity_reason_promise_theirs_unattributed,
  moveRequested: m.activity_reason_move_requested_unattributed,
  followUp: m.activity_reason_follow_up_unattributed,
  storyUpdated: () => m.activity_reason_story_updated({ agent: CIRCLE_AGENT_DISPLAY_NAME }),
  storyWritten: () => m.activity_reason_story_written({ agent: CIRCLE_AGENT_DISPLAY_NAME }),
  storyNotFound: () => m.activity_reason_story_not_found({ agent: CIRCLE_AGENT_DISPLAY_NAME }),
  storyWriteFailed: () =>
    m.activity_reason_story_write_failed({ agent: CIRCLE_AGENT_DISPLAY_NAME }),
};

const BY_AGENT: Readonly<Partial<Record<ActivityReason, (inputs: { agent: string }) => string>>> = {
  agentNeedsInput: m.activity_reason_agent_needs_input,
  agentFinished: m.activity_reason_agent_finished,
  agentApproval: m.activity_reason_agent_approval,
  agentQuestion: m.activity_reason_agent_question,
  agentChanges: m.activity_reason_agent_changes,
  agentDone: m.activity_reason_agent_finished,
  agentFailed: m.activity_reason_agent_failed,
};

type ReasonSubject = Pick<ActivityEntry, "reason" | "actor" | "agentKind">;

const agentLabel = ({ actor, agentKind }: ReasonSubject) => {
  if (agentKind === null) return m.activity_agent_yours();

  const agent = agentKindName(agentKind);

  return actor === null ? agent : m.activity_agent_of({ name: actor.firstName, agent });
};

export const reasonText = (subject: ReasonSubject) => {
  const { reason, actor } = subject;
  const byAgent = BY_AGENT[reason];

  if (byAgent !== undefined) return byAgent({ agent: agentLabel(subject) });

  const named = NAMED[reason];

  if (named === undefined || actor === null) return PLAIN[reason]();

  return named.named({ name: actor.firstName });
};

const UNTITLED_LABELS: Readonly<Partial<Record<ActivitySubjectKind, () => string>>> = {
  dm: m.activity_direct_message,
  chatMessage: m.activity_chat_message,
  promise: m.dm_extras_promise_menu_label,
  moveRequest: m.dm_extras_move_menu,
  story: m.stories_untitled,
};

export const untitledLabel = (subjectKind: ActivitySubjectKind) =>
  (UNTITLED_LABELS[subjectKind] ?? m.activity_untitled)();

const NEEDS_YOUR: Readonly<Partial<Record<string, () => string>>> = {
  reply: m.activity_needs_your_reply,
  answer: m.activity_needs_your_answer,
  approve: m.activity_needs_your_approval,
  makeDecision: m.activity_needs_your_decision,
  review: m.activity_needs_your_review,
} satisfies Partial<Record<ActivityVerb, () => string>>;

export const needsYouLabel = ({ requestVerbs }: Pick<ActivityEntry, "requestVerbs">) => {
  if (requestVerbs.length > 1) return m.activity_requests_need_you({ count: requestVerbs.length });

  const [verb] = requestVerbs;
  const label = verb ? NEEDS_YOUR[verb] : undefined;

  return label?.() ?? m.activity_needs_you();
};

export const VERB_LABELS: Readonly<Record<ActivityVerb, () => string>> = {
  reply: m.activity_verb_reply,
  answer: m.activity_verb_answer,
  makeDecision: m.activity_verb_make_decision,
  readDecision: m.activity_verb_read_decision,
  join: m.activity_verb_join,
  callBack: m.activity_verb_call_back,
  review: m.activity_verb_review,
  openSummary: m.activity_verb_open_summary,
  approve: m.activity_verb_approve,
  retry: m.activity_verb_retry,
  readRecap: m.activity_verb_read_recap,
  sendRecap: m.activity_verb_send_recap,
  reconnect: m.activity_verb_reconnect,
  markDone: m.activity_verb_mark_done,
  nudge: m.activity_verb_nudge,
  openChat: m.activity_verb_open_chat,
  openApp: m.activity_verb_open_app,
};

export const SNOOZE_PRESETS: ReadonlyArray<{
  readonly preset: ActivitySnoozePreset;
  readonly label: () => string;
}> = [
  { preset: "laterToday", label: m.activity_snooze_later_today },
  { preset: "tomorrow", label: m.activity_snooze_tomorrow },
  { preset: "nextWeek", label: m.activity_snooze_next_week },
];

export const snoozeLabel = ({ subjectKind }: Pick<ActivityEntry, "subjectKind">) =>
  subjectKind === "conversation" || subjectKind === "dm"
    ? m.activity_snooze_conversation()
    : m.activity_snooze();
