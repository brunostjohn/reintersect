import type {
  ActivityReason,
  ActivitySnoozePreset,
  ActivitySubjectKind,
  ActivityVerb,
} from "@reintersect/effect/schema";
import type { ActivityEntry } from "./types";
import ArrowRightToLine from "@lucide/svelte/icons/arrow-right-to-line";
import AtSign from "@lucide/svelte/icons/at-sign";
import AudioLines from "@lucide/svelte/icons/audio-lines";
import Bell from "@lucide/svelte/icons/bell";
import Blocks from "@lucide/svelte/icons/blocks";
import BookOpenText from "@lucide/svelte/icons/book-open-text";
import Bot from "@lucide/svelte/icons/bot";
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
import FolderInput from "@lucide/svelte/icons/folder-input";
import Gavel from "@lucide/svelte/icons/gavel";
import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
import Hourglass from "@lucide/svelte/icons/hourglass";
import KeyRound from "@lucide/svelte/icons/key-round";
import MessageCircleQuestion from "@lucide/svelte/icons/message-circle-question";
import MessageSquare from "@lucide/svelte/icons/message-square";
import MessageSquarePlus from "@lucide/svelte/icons/message-square-plus";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import PackageCheck from "@lucide/svelte/icons/package-check";
import PenLine from "@lucide/svelte/icons/pen-line";
import Phone from "@lucide/svelte/icons/phone";
import PhoneMissed from "@lucide/svelte/icons/phone-missed";
import SearchX from "@lucide/svelte/icons/search-x";
import Send from "@lucide/svelte/icons/send";
import Share2 from "@lucide/svelte/icons/share-2";
import ShieldQuestion from "@lucide/svelte/icons/shield-question";
import Unplug from "@lucide/svelte/icons/unplug";
import UserPlus from "@lucide/svelte/icons/user-plus";
import UsersRound from "@lucide/svelte/icons/users-round";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/database/circleAgent";
import { agentKindName } from "$lib/components/agents/composer/agentKind";

export type ReasonIcon = typeof Bell;

const WAITING_TONE = "text-tone-warning";
const SETTLED_TONE = "text-tone-success";
const FAILED_TONE = "text-destructive";
const QUIET_TONE = "text-muted-foreground";

export const REASON_GLYPHS: Readonly<Record<ActivityReason, { icon: ReasonIcon; tone: string }>> = {
  waitingOnYou: { icon: Hourglass, tone: WAITING_TONE },
  mentioned: { icon: AtSign, tone: QUIET_TONE },
  repliedToYou: { icon: CornerUpLeft, tone: QUIET_TONE },
  agreed: { icon: UsersRound, tone: QUIET_TONE },
  decided: { icon: Gavel, tone: SETTLED_TONE },
  decisionReview: { icon: Gavel, tone: WAITING_TONE },
  inConversation: { icon: MessagesSquare, tone: QUIET_TONE },
  followingCircle: { icon: Bell, tone: QUIET_TONE },
  addedToCircle: { icon: UserPlus, tone: QUIET_TONE },
  agentNeedsInput: { icon: Bot, tone: WAITING_TONE },
  agentFinished: { icon: Bot, tone: QUIET_TONE },
  agentApproval: { icon: ShieldQuestion, tone: WAITING_TONE },
  agentQuestion: { icon: MessageCircleQuestion, tone: WAITING_TONE },
  agentChanges: { icon: GitPullRequest, tone: QUIET_TONE },
  agentDone: { icon: CircleCheck, tone: QUIET_TONE },
  agentFailed: { icon: CircleAlert, tone: FAILED_TONE },
  agentStarted: { icon: MessageSquarePlus, tone: QUIET_TONE },
  agentShared: { icon: Share2, tone: QUIET_TONE },
  agentAnswered: { icon: Bot, tone: QUIET_TONE },
  movedFromDm: { icon: ArrowRightToLine, tone: QUIET_TONE },
  callSoon: { icon: Phone, tone: QUIET_TONE },
  callLive: { icon: Phone, tone: WAITING_TONE },
  callSummary: { icon: AudioLines, tone: QUIET_TONE },
  callRecapToSend: { icon: Send, tone: WAITING_TONE },
  callScheduled: { icon: CalendarClock, tone: QUIET_TONE },
  callMoved: { icon: CalendarClock, tone: QUIET_TONE },
  callMissed: { icon: PhoneMissed, tone: WAITING_TONE },
  direct: { icon: MessageSquare, tone: QUIET_TONE },
  appActivity: { icon: Blocks, tone: QUIET_TONE },
  appPublishRequested: { icon: PackageCheck, tone: WAITING_TONE },
  appAssigned: { icon: Blocks, tone: QUIET_TONE },
  integrationLost: { icon: Unplug, tone: WAITING_TONE },
  modelAccountLapsed: { icon: KeyRound, tone: WAITING_TONE },
  promiseDue: { icon: CalendarClock, tone: WAITING_TONE },
  promiseOverdue: { icon: CalendarClock, tone: WAITING_TONE },
  promiseTheirs: { icon: CalendarClock, tone: QUIET_TONE },
  moveRequested: { icon: FolderInput, tone: WAITING_TONE },
  followUp: { icon: Hourglass, tone: QUIET_TONE },
  storyUpdated: { icon: PenLine, tone: QUIET_TONE },
  storyWritten: { icon: BookOpenText, tone: QUIET_TONE },
  storyNotFound: { icon: SearchX, tone: QUIET_TONE },
  storyWriteFailed: { icon: CircleAlert, tone: FAILED_TONE },
};

export const reasonTone = (reason: ActivityReason | undefined) => {
  const tone = reason === undefined ? QUIET_TONE : REASON_GLYPHS[reason].tone;

  return tone === QUIET_TONE ? undefined : tone;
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
  { preset: "untilReply", label: m.activity_snooze_until_reply },
];

export const ACTIVITY_SNOOZE_PRESETS = SNOOZE_PRESETS.filter(
  ({ preset }) => preset !== "untilReply",
);

export const snoozeLabel = ({ subjectKind }: Pick<ActivityEntry, "subjectKind">) =>
  subjectKind === "conversation" || subjectKind === "dm"
    ? m.activity_snooze_conversation()
    : m.activity_snooze();
