import type { TaskPhase } from "@/components/agents/panel/types";
import type {
  ActivityIconName,
  HarnessBackgroundCommandStep,
  HarnessMonitorStep,
  HarnessSubagentStep,
  LabelSegment,
  StepActivity,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import {
  activityOf,
  ELLIPSIS,
  ongoingLabel,
  phraseSegment,
  plainActivity,
  sentenceCase,
  subjectSegment,
  textSegment,
} from "./activityLabels";

interface TaskDescription {
  readonly description?: string | null;
}

interface PhaseSentence {
  readonly icon: ActivityIconName;
  readonly lead: string;
  readonly tail: string;
}

const filled = (text: string | null | undefined) =>
  Option.filter(Option.fromNullable(text?.trim()), (value) => value !== "");

const sentenceOf = (subject: LabelSegment, { icon, lead, tail }: PhaseSentence) =>
  activityOf(icon, [textSegment(lead), subject, textSegment(tail)]);

export const subagentTaskName = (step: HarnessSubagentStep, task: TaskDescription) =>
  Option.getOrElse(
    Array.findFirst([step.description, task.description], (candidate) => filled(candidate)),
    () => "",
  );

const SUBAGENT_SENTENCES: Readonly<Record<TaskPhase, () => PhaseSentence>> = {
  running: () => ({ icon: "bot", lead: m.agents_activity_subagent_running_lead(), tail: ELLIPSIS }),
  stillRunning: () => ({
    icon: "bot",
    lead: m.agents_activity_subagent_still_running_lead(),
    tail: ".",
  }),
  completed: () => ({ icon: "bot", lead: m.agents_activity_subagent_ran_lead(), tail: "." }),
  failed: () => ({ icon: "alert", lead: m.agents_activity_subagent_failed_lead(), tail: "." }),
  cancelled: () => ({ icon: "ban", lead: m.agents_activity_subagent_stopped_lead(), tail: "." }),
  lost: () => ({
    icon: "alert",
    lead: m.agents_activity_subagent_lost_lead(),
    tail: m.agents_activity_task_lost_tail(),
  }),
};

const SUBAGENT_LABELS: Readonly<Record<TaskPhase, () => StepActivity>> = {
  running: () => plainActivity("bot", ongoingLabel(m.agents_activity_subagent_running())),
  stillRunning: () => plainActivity("bot", m.agents_activity_subagent_still_running()),
  completed: () => plainActivity("bot", m.agents_activity_subagent_ran()),
  failed: () => plainActivity("alert", m.agents_activity_subagent_failed()),
  cancelled: () => plainActivity("ban", m.agents_activity_subagent_stopped()),
  lost: () => plainActivity("alert", m.agents_activity_subagent_lost()),
};

export const subagentTaskActivity = (
  step: HarnessSubagentStep,
  task: TaskDescription,
  phase: TaskPhase,
) => {
  const name = subagentTaskName(step, task);

  return name === ""
    ? SUBAGENT_LABELS[phase]()
    : sentenceOf(phraseSegment(sentenceCase(name)), SUBAGENT_SENTENCES[phase]());
};

export const backgroundCommandTaskActivity = (
  step: HarnessBackgroundCommandStep,
  phase: TaskPhase,
) => {
  const inBackground = m.agents_activity_background_command_tail();
  const sentences: Readonly<Record<TaskPhase, () => PhaseSentence>> = {
    running: () => ({
      icon: "terminal",
      lead: m.agents_activity_command_running_lead(),
      tail: `${inBackground}${ELLIPSIS}`,
    }),
    stillRunning: () => ({
      icon: "terminal",
      lead: m.agents_activity_background_command_still_running_lead(),
      tail: `${inBackground}.`,
    }),
    completed: () => ({
      icon: "terminal",
      lead: m.agents_activity_command_ran_lead(),
      tail: `${inBackground}.`,
    }),
    failed: () => ({
      icon: "alert",
      lead: m.agents_activity_command_failed_lead(),
      tail: `${inBackground}.`,
    }),
    cancelled: () => ({ icon: "ban", lead: m.agents_activity_command_stopped_lead(), tail: "." }),
    lost: () => ({ icon: "alert", lead: "", tail: m.agents_activity_task_lost_tail() }),
  };

  return sentenceOf(subjectSegment(step.command), sentences[phase]());
};

const MONITOR_SENTENCES: Readonly<Record<TaskPhase, () => PhaseSentence>> = {
  running: () => ({ icon: "eye", lead: m.agents_activity_monitor_watching_lead(), tail: ELLIPSIS }),
  stillRunning: () => ({
    icon: "eye",
    lead: m.agents_activity_monitor_still_watching_lead(),
    tail: ".",
  }),
  completed: () => ({ icon: "eye", lead: m.agents_activity_monitor_watched_lead(), tail: "." }),
  failed: () => ({ icon: "alert", lead: m.agents_activity_monitor_failed_lead(), tail: "." }),
  cancelled: () => ({ icon: "ban", lead: m.agents_activity_monitor_stopped_lead(), tail: "." }),
  lost: () => ({
    icon: "alert",
    lead: m.agents_activity_monitor_watching_lead(),
    tail: m.agents_activity_task_lost_tail(),
  }),
};

export const monitorTaskActivity = (
  step: HarnessMonitorStep,
  task: TaskDescription,
  phase: TaskPhase,
) =>
  Option.map(
    Option.firstSomeOf<LabelSegment>([
      Option.map(
        Option.orElse(filled(task.description), () => filled(step.description)),
        (description) => phraseSegment(sentenceCase(description)),
      ),
      Option.map(filled(step.command), subjectSegment),
      Option.map(filled(step.url), subjectSegment),
    ]),
    (subject) => sentenceOf(subject, MONITOR_SENTENCES[phase]()),
  );
