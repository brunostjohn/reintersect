import type { ConversationTask, TaskPhase } from "$lib/components/agents/activity/types";
import type { PartActivity } from "$lib/components/agents/parts/activity";
import type {
  HarnessBackgroundCommandStep,
  HarnessMonitorStep,
  HarnessSubagentStep,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";
import { ALERT_ICON, BAN_ICON } from "$lib/components/agents/parts/activity";
import {
  phraseSegment,
  subjectSegment,
  textSegment,
} from "$lib/components/agents/parts/codingLabels";
import { ELLIPSIS, ongoingLabel } from "$lib/components/agents/parts/sentence";
import { sentenceCase } from "./harnessStepActivity";
import { activityOf, EYE_ICON, SUBAGENT_ICON, TERMINAL_ICON } from "./harnessStepPhase";

interface SubagentTaskActivityOptions {
  readonly step: HarnessSubagentStep;
  readonly task: Pick<ConversationTask, "description">;
  readonly phase: TaskPhase;
}

interface BackgroundCommandTaskActivityOptions {
  readonly step: HarnessBackgroundCommandStep;
  readonly phase: TaskPhase;
}

interface MonitorTaskActivityOptions {
  readonly step: HarnessMonitorStep;
  readonly task: Pick<ConversationTask, "description">;
  readonly phase: TaskPhase;
}

export const subagentDescription = ({ step, task }: Omit<SubagentTaskActivityOptions, "phase">) =>
  pipe(
    [step.description, task.description],
    Array.findFirst((candidate) =>
      Option.filter(Option.fromNullable(candidate?.trim()), (text) => text !== ""),
    ),
    Option.getOrElse(() => ""),
  );

const describedSubagentTask = (phase: TaskPhase, description: string) => {
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    phraseSegment(sentenceCase(description)),
    textSegment(tail),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () =>
      activityOf(SUBAGENT_ICON, sentence(m.agents_activity_subagent_running_lead(), ELLIPSIS)),
    ),
    Match.when("stillRunning", () =>
      activityOf(SUBAGENT_ICON, sentence(m.agents_activity_subagent_still_running_lead(), ".")),
    ),
    Match.when("completed", () =>
      activityOf(SUBAGENT_ICON, sentence(m.agents_activity_subagent_ran_lead(), ".")),
    ),
    Match.when("failed", () =>
      activityOf(ALERT_ICON, sentence(m.agents_activity_subagent_failed_lead(), ".")),
    ),
    Match.when("cancelled", () =>
      activityOf(BAN_ICON, sentence(m.agents_activity_subagent_stopped_lead(), ".")),
    ),
    Match.when("lost", () =>
      activityOf(
        ALERT_ICON,
        sentence(m.agents_activity_subagent_lost_lead(), m.agents_activity_task_lost_tail()),
      ),
    ),
    Match.exhaustive,
  );
};

const undescribedSubagentTask = (phase: TaskPhase) =>
  Match.value(phase).pipe(
    Match.when(
      "running",
      (): PartActivity => ({
        icon: SUBAGENT_ICON,
        label: ongoingLabel(m.agents_activity_subagent_running()),
      }),
    ),
    Match.when(
      "stillRunning",
      (): PartActivity => ({
        icon: SUBAGENT_ICON,
        label: m.agents_activity_subagent_still_running(),
      }),
    ),
    Match.when(
      "completed",
      (): PartActivity => ({ icon: SUBAGENT_ICON, label: m.agents_activity_subagent_ran() }),
    ),
    Match.when(
      "failed",
      (): PartActivity => ({ icon: ALERT_ICON, label: m.agents_activity_subagent_failed() }),
    ),
    Match.when(
      "cancelled",
      (): PartActivity => ({ icon: BAN_ICON, label: m.agents_activity_subagent_stopped() }),
    ),
    Match.when(
      "lost",
      (): PartActivity => ({ icon: ALERT_ICON, label: m.agents_activity_subagent_lost() }),
    ),
    Match.exhaustive,
  );

export const getSubagentTaskActivity = ({ step, task, phase }: SubagentTaskActivityOptions) => {
  const description = subagentDescription({ step, task });

  return description === ""
    ? undescribedSubagentTask(phase)
    : describedSubagentTask(phase, description);
};

export const getBackgroundCommandTaskActivity = ({
  step,
  phase,
}: BackgroundCommandTaskActivityOptions) => {
  const inBackground = m.agents_activity_background_command_tail();
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    subjectSegment(step.command),
    textSegment(tail),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () =>
      activityOf(
        TERMINAL_ICON,
        sentence(m.agents_activity_command_running_lead(), `${inBackground}${ELLIPSIS}`),
      ),
    ),
    Match.when("stillRunning", () =>
      activityOf(
        TERMINAL_ICON,
        sentence(m.agents_activity_background_command_still_running_lead(), `${inBackground}.`),
      ),
    ),
    Match.when("completed", () =>
      activityOf(TERMINAL_ICON, sentence(m.agents_activity_command_ran_lead(), `${inBackground}.`)),
    ),
    Match.when("failed", () =>
      activityOf(ALERT_ICON, sentence(m.agents_activity_command_failed_lead(), `${inBackground}.`)),
    ),
    Match.when("cancelled", () =>
      activityOf(BAN_ICON, sentence(m.agents_activity_command_stopped_lead(), ".")),
    ),
    Match.when("lost", () =>
      activityOf(ALERT_ICON, sentence("", m.agents_activity_task_lost_tail())),
    ),
    Match.exhaustive,
  );
};

const filled = (text: string | undefined) =>
  Option.filter(Option.fromNullable(text?.trim()), (value) => value !== "");

const monitorTaskSubject = ({ step, task }: Omit<MonitorTaskActivityOptions, "phase">) =>
  Option.firstSomeOf([
    Option.map(
      Option.orElse(filled(task.description), () => filled(step.description)),
      (description) => phraseSegment(sentenceCase(description)),
    ),
    Option.map(filled(step.command), subjectSegment),
    Option.map(filled(step.url), subjectSegment),
  ]);

export const getMonitorTaskActivity = ({ step, task, phase }: MonitorTaskActivityOptions) =>
  Option.map(monitorTaskSubject({ step, task }), (subject) => {
    const sentence = (lead: string, tail: string) => [
      textSegment(lead),
      subject,
      textSegment(tail),
    ];

    return Match.value(phase).pipe(
      Match.when("running", () =>
        activityOf(EYE_ICON, sentence(m.agents_activity_monitor_watching_lead(), ELLIPSIS)),
      ),
      Match.when("stillRunning", () =>
        activityOf(EYE_ICON, sentence(m.agents_activity_monitor_still_watching_lead(), ".")),
      ),
      Match.when("completed", () =>
        activityOf(EYE_ICON, sentence(m.agents_activity_monitor_watched_lead(), ".")),
      ),
      Match.when("failed", () =>
        activityOf(ALERT_ICON, sentence(m.agents_activity_monitor_failed_lead(), ".")),
      ),
      Match.when("cancelled", () =>
        activityOf(BAN_ICON, sentence(m.agents_activity_monitor_stopped_lead(), ".")),
      ),
      Match.when("lost", () =>
        activityOf(
          ALERT_ICON,
          sentence(m.agents_activity_monitor_watching_lead(), m.agents_activity_task_lost_tail()),
        ),
      ),
      Match.exhaustive,
    );
  });
