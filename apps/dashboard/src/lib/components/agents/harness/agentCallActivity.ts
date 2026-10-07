import type { PartActivity, PartActivityIcon } from "$lib/components/agents/parts/activity";
import type { HarnessAgentAction, HarnessAgentCallStep, HarnessStepPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option, Record } from "effect";
import { ALERT_ICON, BAN_ICON } from "$lib/components/agents/parts/activity";
import { phraseSegment, textSegment } from "$lib/components/agents/parts/codingLabels";
import { ELLIPSIS, ongoingLabel } from "$lib/components/agents/parts/sentence";
import { activityOf, DECLINED, phaseOf, SUBAGENT_ICON } from "./harnessStepPhase";

export type AgentCallPhase = "running" | "done" | "timedOut" | "failed" | "stopped" | "declined";

type LabelledPhase = Exclude<AgentCallPhase, "declined">;

type PhaseCopy = Readonly<Record<LabelledPhase, () => string>>;

interface AgentCallActivityOptions {
  readonly step: HarnessAgentCallStep;
  readonly phase: AgentCallPhase;
  readonly name: Option.Option<string>;
}

const TRAILING_PUNCTUATION = /[.!?…]+$/u;

const ICONS: Readonly<Record<LabelledPhase, PartActivityIcon>> = {
  running: SUBAGENT_ICON,
  done: SUBAGENT_ICON,
  timedOut: SUBAGENT_ICON,
  failed: ALERT_ICON,
  stopped: BAN_ICON,
};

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

const WAIT_COUNTS: Readonly<Record<LabelledPhase, (count: number) => string>> = {
  running: (count) => m.agents_activity_agent_wait_running_count({ count }),
  done: (count) => m.agents_activity_agent_wait_done_count({ count }),
  timedOut: (count) => m.agents_activity_agent_wait_timed_out_count({ count }),
  failed: (count) => m.agents_activity_agent_wait_failed_count({ count }),
  stopped: (count) => m.agents_activity_agent_wait_stopped_count({ count }),
};

const AGENT_STATUS_LABELS: Record.ReadonlyRecord<string, () => string> = {
  pendingInit: () => m.agents_activity_agent_status_starting(),
  running: () => m.agents_activity_agent_status_running(),
  completed: () => m.agents_activity_agent_status_finished(),
  errored: () => m.agents_activity_agent_status_failed(),
  interrupted: () => m.agents_activity_agent_status_interrupted(),
  shutdown: () => m.agents_activity_agent_status_closed(),
  notFound: () => m.agents_activity_agent_status_not_found(),
};

const settledPhase = ({ undelivered, timedOut }: HarnessAgentCallStep): AgentCallPhase => {
  if (undelivered) return "failed";

  return timedOut ? "timedOut" : "done";
};

const ended = (phase: LabelledPhase, label: string) =>
  phase === "running" ? ongoingLabel(label) : label;

export const agentCallPhase = (part: HarnessStepPart, step: HarnessAgentCallStep) => {
  const phase = phaseOf(part);

  return phase === "settled" ? settledPhase(step) : phase;
};

export const getAgentCallActivity = ({
  step,
  phase,
  name,
}: AgentCallActivityOptions): PartActivity => {
  if (phase === "declined") return DECLINED;

  const icon = ICONS[phase];

  if (step.action === "wait" && step.targets.length > 1) {
    return { icon, label: ended(phase, WAIT_COUNTS[phase](step.targets.length)) };
  }

  return Option.match(name, {
    onNone: () => ({ icon, label: ended(phase, UNNAMED[step.action][phase]()) }),
    onSome: (description) =>
      activityOf(icon, [
        textSegment(LEADS[step.action][phase]()),
        phraseSegment(description.replace(TRAILING_PUNCTUATION, "")),
        textSegment(phase === "running" ? ELLIPSIS : "."),
      ]),
  });
};

export const agentStatusLabel = (status: string | undefined) =>
  Option.map(
    Option.flatMap(Option.fromNullable(status), (key) => Record.get(AGENT_STATUS_LABELS, key)),
    (label) => label(),
  );
