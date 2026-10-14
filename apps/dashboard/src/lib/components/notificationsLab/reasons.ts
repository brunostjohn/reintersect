import type { LabPrimaryAction, LabReason, LabReasonKind, LabSubjectKind } from "./types";
import AtSign from "@lucide/svelte/icons/at-sign";
import AudioLines from "@lucide/svelte/icons/audio-lines";
import Bell from "@lucide/svelte/icons/bell";
import Blocks from "@lucide/svelte/icons/blocks";
import Bot from "@lucide/svelte/icons/bot";
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
import Gavel from "@lucide/svelte/icons/gavel";
import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
import Hourglass from "@lucide/svelte/icons/hourglass";
import MessageCircleQuestion from "@lucide/svelte/icons/message-circle-question";
import MessageSquare from "@lucide/svelte/icons/message-square";
import MessageSquarePlus from "@lucide/svelte/icons/message-square-plus";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Phone from "@lucide/svelte/icons/phone";
import Send from "@lucide/svelte/icons/send";
import Share2 from "@lucide/svelte/icons/share-2";
import ShieldQuestion from "@lucide/svelte/icons/shield-question";
import Unplug from "@lucide/svelte/icons/unplug";
import UsersRound from "@lucide/svelte/icons/users-round";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export type ReasonIcon = typeof Bell;

const WAITING_TONE = "text-amber-600 dark:text-amber-400";
const SETTLED_TONE = "text-emerald-600 dark:text-emerald-400";
const FAILED_TONE = "text-destructive";
const QUIET_TONE = "text-muted-foreground";

export const REASON_GLYPHS: Record<LabReasonKind, { icon: ReasonIcon; tone: string }> = {
  waitingOnYou: { icon: Hourglass, tone: WAITING_TONE },
  mentioned: { icon: AtSign, tone: QUIET_TONE },
  repliedToYou: { icon: CornerUpLeft, tone: QUIET_TONE },
  agreed: { icon: UsersRound, tone: QUIET_TONE },
  decided: { icon: Gavel, tone: SETTLED_TONE },
  decisionReview: { icon: Gavel, tone: WAITING_TONE },
  inConversation: { icon: MessagesSquare, tone: QUIET_TONE },
  followingCircle: { icon: Bell, tone: QUIET_TONE },
  agentNeedsInput: { icon: Bot, tone: WAITING_TONE },
  agentFinished: { icon: Bot, tone: QUIET_TONE },
  agentApproval: { icon: ShieldQuestion, tone: WAITING_TONE },
  agentQuestion: { icon: MessageCircleQuestion, tone: WAITING_TONE },
  agentChanges: { icon: GitPullRequest, tone: QUIET_TONE },
  agentDone: { icon: CircleCheck, tone: QUIET_TONE },
  agentFailed: { icon: CircleAlert, tone: FAILED_TONE },
  agentStarted: { icon: MessageSquarePlus, tone: QUIET_TONE },
  agentShared: { icon: Share2, tone: QUIET_TONE },
  callSoon: { icon: Phone, tone: QUIET_TONE },
  callLive: { icon: Phone, tone: QUIET_TONE },
  callSummary: { icon: AudioLines, tone: QUIET_TONE },
  callRecapToSend: { icon: Send, tone: WAITING_TONE },
  direct: { icon: MessageSquare, tone: QUIET_TONE },
  appActivity: { icon: Blocks, tone: QUIET_TONE },
  appAssigned: { icon: Blocks, tone: QUIET_TONE },
  integrationLost: { icon: Unplug, tone: WAITING_TONE },
  promiseDue: { icon: CalendarClock, tone: WAITING_TONE },
  promiseOverdue: { icon: CalendarClock, tone: WAITING_TONE },
  promiseTheirs: { icon: CalendarClock, tone: QUIET_TONE },
};

export const reasonText = (reason: LabReason) =>
  Match.value(reason).pipe(
    Match.discriminatorsExhaustive("kind")({
      waitingOnYou: ({ person }) => m.notifications_lab_reason_waiting({ name: person.name }),
      mentioned: ({ person }) => m.notifications_lab_reason_mentioned({ name: person.name }),
      repliedToYou: ({ person }) => m.notifications_lab_reason_replied({ name: person.name }),
      agreed: () => m.notifications_lab_reason_agreed(),
      decided: ({ person }) => m.notifications_lab_reason_decided({ name: person.name }),
      decisionReview: ({ trigger }) => m.notifications_lab_reason_decision_review({ trigger }),
      inConversation: () => m.notifications_lab_reason_in_conversation(),
      followingCircle: () => m.notifications_lab_reason_following(),
      agentNeedsInput: ({ person }) =>
        m.notifications_lab_reason_agent_input({ name: person.name }),
      agentFinished: ({ person }) =>
        m.notifications_lab_reason_agent_finished({ name: person.name }),
      agentApproval: ({ agent }) => m.notifications_lab_reason_agent_approval({ name: agent }),
      agentQuestion: ({ agent }) => m.notifications_lab_reason_agent_question({ name: agent }),
      agentChanges: ({ agent }) => m.notifications_lab_reason_agent_changes({ name: agent }),
      agentDone: ({ agent }) => m.notifications_lab_reason_agent_finished({ name: agent }),
      agentFailed: ({ agent }) => m.notifications_lab_reason_agent_failed({ name: agent }),
      agentStarted: ({ agent }) => m.notifications_lab_reason_agent_started({ name: agent }),
      agentShared: ({ person }) => m.notifications_lab_reason_agent_shared({ name: person.name }),
      callSoon: ({ startsIn }) => m.notifications_lab_reason_call_soon({ startsIn }),
      callLive: ({ count }) => m.notifications_lab_reason_call_live({ count }),
      callSummary: () => m.notifications_lab_reason_call_summary(),
      callRecapToSend: () => m.notifications_lab_reason_call_recap_send(),
      direct: () => m.notifications_lab_reason_direct(),
      appActivity: ({ count }) => m.notifications_lab_reason_app_activity({ count }),
      appAssigned: ({ count }) => m.notifications_lab_reason_app_assigned({ count }),
      integrationLost: ({ provider }) => m.notifications_lab_reason_integration_lost({ provider }),
      promiseDue: ({ due }) => m.notifications_lab_reason_promise({ due }),
      promiseOverdue: ({ due }) => m.notifications_lab_reason_promise_overdue({ due }),
      promiseTheirs: ({ person, due }) =>
        m.notifications_lab_reason_promise_theirs({ name: person.name, due }),
    }),
  );

export const reasonWhy = (reason: LabReason) =>
  Match.value(reason).pipe(
    Match.discriminatorsExhaustive("kind")({
      waitingOnYou: () => m.notifications_lab_why_waiting(),
      mentioned: () => m.notifications_lab_why_mentioned(),
      repliedToYou: () => m.notifications_lab_why_replied(),
      agreed: () => m.notifications_lab_why_agreed(),
      decided: () => m.notifications_lab_why_decided(),
      decisionReview: () => m.notifications_lab_why_decision_review(),
      inConversation: () => m.notifications_lab_why_in_conversation(),
      followingCircle: () => m.notifications_lab_why_following(),
      agentNeedsInput: () => m.notifications_lab_why_agent(),
      agentFinished: () => m.notifications_lab_why_agent(),
      agentApproval: () => m.notifications_lab_why_agent(),
      agentQuestion: () => m.notifications_lab_why_agent(),
      agentChanges: () => m.notifications_lab_why_agent(),
      agentDone: () => m.notifications_lab_why_agent(),
      agentFailed: () => m.notifications_lab_why_agent(),
      agentStarted: () => m.notifications_lab_why_agent_started(),
      agentShared: () => m.notifications_lab_why_agent_shared(),
      callSoon: () => m.notifications_lab_why_call(),
      callLive: () => m.notifications_lab_why_call(),
      callSummary: () => m.notifications_lab_why_call(),
      callRecapToSend: () => m.notifications_lab_why_call_organiser(),
      direct: () => m.notifications_lab_why_direct(),
      appActivity: () => m.notifications_lab_why_app(),
      appAssigned: () => m.notifications_lab_why_app(),
      integrationLost: () => m.notifications_lab_why_integration(),
      promiseDue: () => m.notifications_lab_why_promise(),
      promiseOverdue: () => m.notifications_lab_why_promise(),
      promiseTheirs: () => m.notifications_lab_why_promise_theirs(),
    }),
  );

export const PRIMARY_LABELS: Record<LabPrimaryAction, () => string> = {
  reply: () => m.notifications_lab_action_reply(),
  answer: () => m.notifications_lab_action_answer(),
  makeDecision: () => m.notifications_lab_action_make_decision(),
  readDecision: () => m.notifications_lab_action_read_decision(),
  join: () => m.notifications_lab_action_join(),
  review: () => m.notifications_lab_action_review(),
  openSummary: () => m.notifications_lab_action_open_summary(),
  approve: () => m.notifications_lab_action_approve(),
  retry: () => m.notifications_lab_action_retry(),
  readRecap: () => m.notifications_lab_action_read_recap(),
  sendRecap: () => m.notifications_lab_action_send_recap(),
  reconnect: () => m.notifications_lab_action_reconnect(),
  markDone: () => m.notifications_lab_action_mark_done(),
  nudge: () => m.notifications_lab_action_nudge(),
  openChat: () => m.notifications_lab_action_open_chat_agent(),
  openApp: () => m.notifications_lab_action_open_app(),
};

const FOLD_UNIT: Record<LabSubjectKind, "messages" | "steps" | "updates"> = {
  conversation: "messages",
  dm: "messages",
  agentChat: "steps",
  call: "updates",
  decision: "updates",
  app: "updates",
  integration: "updates",
  promise: "updates",
};

export const moreLabel = (kind: LabSubjectKind, count: number) =>
  Match.value(FOLD_UNIT[kind]).pipe(
    Match.when("messages", () => m.notifications_lab_action_expand({ count })),
    Match.when("steps", () => m.notifications_lab_action_expand_steps({ count })),
    Match.when("updates", () => m.notifications_lab_action_expand_updates({ count })),
    Match.exhaustive,
  );

export const countLabel = (kind: LabSubjectKind, count: number) =>
  Match.value(FOLD_UNIT[kind]).pipe(
    Match.when("messages", () => m.notifications_lab_count_messages({ count })),
    Match.when("steps", () => m.notifications_lab_count_steps({ count })),
    Match.when("updates", () => m.notifications_lab_count_updates({ count })),
    Match.exhaustive,
  );
