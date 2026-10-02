import type { PartActivity } from "$lib/components/agents/parts/activity";
import type { CodingLabelSegment } from "$lib/components/agents/parts/codingLabels";
import type { StepPhase } from "./harnessStepPhase";
import type {
  HarnessDetailStep,
  HarnessMonitorStep,
  HarnessPlanStep,
  HarnessSkillStep,
  HarnessWebPageStep,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { parseLinkUrl } from "@reintersect/effect/links";
import { Match, Option } from "effect";
import { ALERT_ICON, BAN_ICON } from "$lib/components/agents/parts/activity";
import {
  phraseSegment,
  subjectSegment,
  textSegment,
} from "$lib/components/agents/parts/codingLabels";
import { ELLIPSIS, ongoingLabel, settledLabel } from "$lib/components/agents/parts/sentence";
import { activityOf, DECLINED, GLOBE_ICON, TERMINAL_ICON } from "./harnessStepPhase";

export interface StepSection {
  readonly label?: string;
  readonly content: string;
}

interface PhaseLabels {
  readonly running: string;
  readonly settled: string;
  readonly failed: string;
  readonly stopped: string;
}

interface SubjectLeads extends PhaseLabels {
  readonly tail: string;
}

interface SubjectedOptions {
  readonly phase: StepPhase;
  readonly icon: PartActivity["icon"];
  readonly leads: SubjectLeads;
  readonly subject: CodingLabelSegment;
}

const PLAN_ICON = { type: "plan" } as const;

const SKILL_ICON = { type: "skill" } as const;

const TRAILING_SLASH = /\/$/u;

const pageName = (url: string) =>
  Option.match(parseLinkUrl(url), {
    onNone: () => url,
    onSome: ({ hostname, pathname }) => `${hostname}${pathname.replace(TRAILING_SLASH, "")}`,
  });

const phrased = (phase: StepPhase, icon: PartActivity["icon"], labels: PhaseLabels) =>
  Match.value(phase).pipe(
    Match.when("running", (): PartActivity => ({ icon, label: ongoingLabel(labels.running) })),
    Match.when("settled", (): PartActivity => ({ icon, label: settledLabel(labels.settled) })),
    Match.when(
      "failed",
      (): PartActivity => ({
        icon: ALERT_ICON,
        label: settledLabel(labels.failed),
      }),
    ),
    Match.when(
      "stopped",
      (): PartActivity => ({
        icon: BAN_ICON,
        label: settledLabel(labels.stopped),
      }),
    ),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );

const subjected = ({ phase, icon, leads, subject }: SubjectedOptions) => {
  const sentence = (lead: string, end: string) => [
    textSegment(lead),
    subject,
    textSegment(`${leads.tail}${end}`),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () => activityOf(icon, sentence(leads.running, ELLIPSIS))),
    Match.when("settled", () => activityOf(icon, sentence(leads.settled, "."))),
    Match.when("failed", () => activityOf(ALERT_ICON, sentence(leads.failed, "."))),
    Match.when("stopped", () => activityOf(BAN_ICON, sentence(leads.stopped, "."))),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );
};

const webPageActivity = (phase: StepPhase, { url }: HarnessWebPageStep) => {
  const title = url === undefined ? undefined : pageName(url);

  return phrased(phase, GLOBE_ICON, {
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
  phrased(phase, PLAN_ICON, {
    running: m.agents_activity_plan_writing(),
    settled: m.agents_activity_plan_proposed(),
    failed: m.agents_activity_plan_failed(),
    stopped: m.agents_activity_plan_stopped(),
  });

const skillActivity = (phase: StepPhase, { skill }: HarnessSkillStep) =>
  skill === undefined
    ? phrased(phase, SKILL_ICON, {
        running: m.agents_activity_skill_using(),
        settled: m.agents_activity_skill_used(),
        failed: m.agents_activity_skill_failed(),
        stopped: m.agents_activity_skill_stopped(),
      })
    : subjected({
        phase,
        icon: SKILL_ICON,
        leads: {
          running: m.agents_activity_skill_using_lead(),
          settled: m.agents_activity_skill_used_lead(),
          failed: m.agents_activity_skill_failed_lead(),
          stopped: m.agents_activity_skill_stopped_lead(),
          tail: m.agents_activity_skill_tail(),
        },
        subject: subjectSegment(skill),
      });

const monitorSubject = ({ command, url, description }: HarnessMonitorStep) =>
  Option.firstSomeOf([
    Option.map(Option.fromNullable(command), subjectSegment),
    Option.map(Option.fromNullable(url), subjectSegment),
    Option.map(Option.fromNullable(description), phraseSegment),
  ]);

const monitorActivity = (phase: StepPhase, step: HarnessMonitorStep) => {
  const icon = step.command === undefined && step.url !== undefined ? GLOBE_ICON : TERMINAL_ICON;

  return Option.match(monitorSubject(step), {
    onNone: () =>
      phrased(phase, icon, {
        running: m.agents_activity_monitor_starting(),
        settled: m.agents_activity_monitor_started(),
        failed: m.agents_activity_monitor_failed(),
        stopped: m.agents_activity_monitor_stopped(),
      }),
    onSome: (subject) =>
      subjected({
        phase,
        icon,
        leads: {
          running: m.agents_activity_monitor_starting_lead(),
          settled: m.agents_activity_monitor_started_lead(),
          failed: m.agents_activity_monitor_failed_lead(),
          stopped: m.agents_activity_monitor_stopped_lead(),
          tail: "",
        },
        subject,
      }),
  });
};

export const getDetailStepActivity = (phase: StepPhase, step: HarnessDetailStep) =>
  Match.value(step).pipe(
    Match.discriminatorsExhaustive("kind")({
      webPage: (webPage) => webPageActivity(phase, webPage),
      plan: () => planActivity(phase),
      skill: (skill) => skillActivity(phase, skill),
      monitor: (monitor) => monitorActivity(phase, monitor),
    }),
  );

const section = (label: string | undefined, content: string | undefined) =>
  content === undefined ? [] : [{ ...(label === undefined ? {} : { label }), content }];

const planSections = ({ plan }: HarnessPlanStep) => section(m.agents_activity_plan_label(), plan);

const monitorSections = ({ command, url, description }: HarnessMonitorStep) =>
  command === undefined && url === undefined ? [] : section(undefined, description);

export const getDetailStepSections = (step: HarnessDetailStep): ReadonlyArray<StepSection> =>
  Match.value(step).pipe(
    Match.discriminatorsExhaustive("kind")({
      webPage: ({ prompt, summary }) => [
        ...section(m.agents_activity_web_page_prompt(), prompt),
        ...section(m.agents_activity_web_page_summary(), summary),
      ],
      plan: planSections,
      skill: () => [],
      monitor: monitorSections,
    }),
  );
