import type {
  HarnessDetailStep,
  HarnessMonitorStep,
  HarnessWebPageStep,
  LabelSegment,
  StepPhase,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { parseLinkUrl } from "@reintersect/effect/links";
import { Option } from "effect";
import { phrased, phraseSegment, subjected, subjectSegment } from "./activityLabels";

export interface StepSection {
  readonly label?: string;
  readonly content: string;
}

const TRAILING_SLASH = /\/$/u;

const pageName = (url: string) =>
  Option.match(parseLinkUrl(url), {
    onNone: () => url,
    onSome: ({ hostname, pathname }) => `${hostname}${pathname.replace(TRAILING_SLASH, "")}`,
  });

const webPageActivity = (phase: StepPhase, { url }: HarnessWebPageStep) => {
  const title = url === undefined ? undefined : pageName(url);

  return phrased(phase, "globe", {
    running:
      title === undefined
        ? m.agents_activity_view_link_reading()
        : m.agents_activity_view_link_reading_named({ title }),
    settled:
      title === undefined
        ? m.agents_activity_web_page_read()
        : m.agents_activity_view_link_read_named({ title }),
    failed: m.agents_activity_view_link_failed(),
    stopped:
      title === undefined
        ? m.agents_activity_web_page_stopped()
        : m.agents_activity_web_page_stopped_named({ title }),
  });
};

const planActivity = (phase: StepPhase) =>
  phrased(phase, "plan", {
    running: m.agents_activity_plan_writing(),
    settled: m.agents_activity_plan_proposed(),
    failed: m.agents_activity_plan_failed(),
    stopped: m.agents_activity_plan_stopped(),
  });

const skillActivity = (phase: StepPhase, skill: string | undefined) =>
  skill === undefined
    ? phrased(phase, "skill", {
        running: m.agents_activity_skill_using(),
        settled: m.agents_activity_skill_used(),
        failed: m.agents_activity_skill_failed(),
        stopped: m.agents_activity_skill_stopped(),
      })
    : subjected({
        phase,
        icon: "skill",
        leads: {
          running: m.agents_activity_skill_using_lead(),
          settled: m.agents_activity_skill_used_lead(),
          failed: m.agents_activity_skill_failed_lead(),
          stopped: m.agents_activity_skill_stopped_lead(),
        },
        subject: subjectSegment(skill),
        tail: m.agents_activity_skill_tail(),
      });

const monitorSubject = ({ command, url, description }: HarnessMonitorStep) =>
  Option.firstSomeOf<LabelSegment>([
    Option.map(Option.fromNullable(command), subjectSegment),
    Option.map(Option.fromNullable(url), subjectSegment),
    Option.map(Option.fromNullable(description), phraseSegment),
  ]);

const monitorActivity = (phase: StepPhase, step: HarnessMonitorStep) =>
  Option.match(monitorSubject(step), {
    onNone: () =>
      phrased(phase, "eye", {
        running: m.agents_activity_monitor_starting(),
        settled: m.agents_activity_monitor_started(),
        failed: m.agents_activity_monitor_failed(),
        stopped: m.agents_activity_monitor_stopped(),
      }),
    onSome: (subject) =>
      subjected({
        phase,
        icon: "eye",
        leads: {
          running: m.agents_activity_monitor_starting_lead(),
          settled: m.agents_activity_monitor_started_lead(),
          failed: m.agents_activity_monitor_failed_lead(),
          stopped: m.agents_activity_monitor_stopped_lead(),
        },
        subject,
      }),
  });

export const detailStepActivity = (phase: StepPhase, step: HarnessDetailStep) => {
  switch (step.kind) {
    case "webPage":
      return webPageActivity(phase, step);
    case "plan":
      return planActivity(phase);
    case "skill":
      return skillActivity(phase, step.skill);
    default:
      return monitorActivity(phase, step);
  }
};

const section = (label: string | undefined, content: string | undefined): StepSection[] =>
  content === undefined ? [] : [{ ...(label === undefined ? {} : { label }), content }];

export const detailStepSections = (step: HarnessDetailStep) => {
  switch (step.kind) {
    case "webPage":
      return [
        ...section(m.agents_activity_web_page_prompt(), step.prompt),
        ...section(m.agents_activity_web_page_summary(), step.summary),
      ];
    case "plan":
      return section(m.agents_activity_plan_label(), step.plan);
    case "skill":
      return [];
    default:
      return step.command === undefined && step.url === undefined
        ? []
        : section(undefined, step.description);
  }
};
