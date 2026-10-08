import type {
  HarnessAgentAction,
  HarnessAgentCallStep,
  HarnessStepPart,
  StepActivity,
} from "./types";
import { m } from "@reintersect/copy/messages";
import {
  activityOf,
  DECLINED,
  ELLIPSIS,
  ongoingLabel,
  phaseOf,
  phraseSegment,
  plainActivity,
  textSegment,
} from "./activityLabels";

type AgentCallPhase = "running" | "done" | "timedOut" | "failed" | "stopped";

type PhaseCopy = Readonly<Record<AgentCallPhase, () => string>>;

const TRAILING_PUNCTUATION = /[.!?…]+$/u;

const LEADS: Readonly<Record<HarnessAgentAction, PhaseCopy>> = {
  message: {
    running: () => m.agents_activity_agent_message_running_lead(),
    done: () => m.agents_activity_agent_message_sent_lead(),
    timedOut: () => m.agents_activity_agent_message_sent_lead(),
    failed: () => m.agents_activity_agent_message_failed_lead(),
    stopped: () => m.agents_activity_agent_message_stopped_lead(),
  },
  wait: {
    running: () => m.agents_activity_agent_wait_running_lead(),
    done: () => m.agents_activity_agent_wait_done_lead(),
    timedOut: () => m.agents_activity_agent_wait_timed_out_lead(),
    failed: () => m.agents_activity_agent_wait_failed_lead(),
    stopped: () => m.agents_activity_agent_wait_stopped_lead(),
  },
  close: {
    running: () => m.agents_activity_agent_close_running_lead(),
    done: () => m.agents_activity_agent_close_done_lead(),
    timedOut: () => m.agents_activity_agent_close_done_lead(),
    failed: () => m.agents_activity_agent_close_failed_lead(),
    stopped: () => m.agents_activity_agent_close_stopped_lead(),
  },
  resume: {
    running: () => m.agents_activity_agent_resume_running_lead(),
    done: () => m.agents_activity_agent_resume_done_lead(),
    timedOut: () => m.agents_activity_agent_resume_done_lead(),
    failed: () => m.agents_activity_agent_resume_failed_lead(),
    stopped: () => m.agents_activity_agent_resume_stopped_lead(),
  },
};

const UNNAMED: Readonly<Record<HarnessAgentAction, PhaseCopy>> = {
  message: {
    running: () => m.agents_activity_agent_message_running(),
    done: () => m.agents_activity_agent_message_sent(),
    timedOut: () => m.agents_activity_agent_message_sent(),
    failed: () => m.agents_activity_agent_message_failed(),
    stopped: () => m.agents_activity_agent_message_stopped(),
  },
  wait: {
    running: () => m.agents_activity_agent_wait_running(),
    done: () => m.agents_activity_agent_wait_done(),
    timedOut: () => m.agents_activity_agent_wait_timed_out(),
    failed: () => m.agents_activity_agent_wait_failed(),
    stopped: () => m.agents_activity_agent_wait_stopped(),
  },
  close: {
    running: () => m.agents_activity_agent_close_running(),
    done: () => m.agents_activity_agent_close_done(),
    timedOut: () => m.agents_activity_agent_close_done(),
    failed: () => m.agents_activity_agent_close_failed(),
    stopped: () => m.agents_activity_agent_close_stopped(),
  },
  resume: {
    running: () => m.agents_activity_agent_resume_running(),
    done: () => m.agents_activity_agent_resume_done(),
    timedOut: () => m.agents_activity_agent_resume_done(),
    failed: () => m.agents_activity_agent_resume_failed(),
    stopped: () => m.agents_activity_agent_resume_stopped(),
  },
};

const WAIT_COUNTS: Readonly<Record<AgentCallPhase, (count: number) => string>> = {
  running: (count) => m.agents_activity_agent_wait_running_count({ count }),
  done: (count) => m.agents_activity_agent_wait_done_count({ count }),
  timedOut: (count) => m.agents_activity_agent_wait_timed_out_count({ count }),
  failed: (count) => m.agents_activity_agent_wait_failed_count({ count }),
  stopped: (count) => m.agents_activity_agent_wait_stopped_count({ count }),
};

const AGENT_STATUS_LABELS: Readonly<Record<string, () => string>> = {
  pendingInit: () => m.agents_activity_agent_status_starting(),
  running: () => m.agents_activity_agent_status_running(),
  completed: () => m.agents_activity_agent_status_finished(),
  errored: () => m.agents_activity_agent_status_failed(),
  interrupted: () => m.agents_activity_agent_status_interrupted(),
  shutdown: () => m.agents_activity_agent_status_closed(),
  notFound: () => m.agents_activity_agent_status_not_found(),
};

const callPhase = (part: HarnessStepPart, step: HarnessAgentCallStep) => {
  const phase = phaseOf(part);

  if (phase !== "settled") return phase;
  if (step.undelivered) return "failed";

  return step.timedOut ? "timedOut" : "done";
};

const ICONS: Readonly<Record<AgentCallPhase, StepActivity["icon"]>> = {
  running: "bot",
  done: "bot",
  timedOut: "bot",
  failed: "alert",
  stopped: "ban",
};

const ended = (phase: AgentCallPhase, label: string) =>
  phase === "running" ? ongoingLabel(label) : label;

export const agentCallActivity = (
  part: HarnessStepPart,
  step: HarnessAgentCallStep,
  name?: string,
): StepActivity => {
  const phase = callPhase(part, step);

  if (phase === "declined") return DECLINED;

  const icon = ICONS[phase];

  if (step.action === "wait" && step.targets.length > 1)
    return plainActivity(icon, ended(phase, WAIT_COUNTS[phase](step.targets.length)));
  if (name === undefined) return plainActivity(icon, ended(phase, UNNAMED[step.action][phase]()));

  return activityOf(icon, [
    textSegment(LEADS[step.action][phase]()),
    phraseSegment(name.replace(TRAILING_PUNCTUATION, "")),
    textSegment(phase === "running" ? ELLIPSIS : "."),
  ]);
};

export const agentStatusLabel = (status: string | undefined) =>
  status === undefined ? undefined : AGENT_STATUS_LABELS[status]?.();
