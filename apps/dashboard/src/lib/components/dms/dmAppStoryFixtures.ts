// i18n-ignore-file: story fixture content standing in for app answers in a DM
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { AppInvocationRow } from "$lib/components/circleChat/apps/invocations/types";
import type { DmStoryMessage, DmStoryPerson } from "./dmStoryFixtures";
import { COMPLETE } from "$lib/components/agents/storyZero";
import {
  DM_STORY_NOW,
  DM_STORY_PARTNER,
  DM_STORY_THREAD,
  DM_STORY_VIEWER,
  dmStoryMessage,
  textContent,
} from "./dmStoryFixtures";

const MINUTE = 60_000;

interface StoryApp {
  readonly id: string;
  readonly installId: string;
  readonly name: string;
  readonly iconAssetId: null;
}

const DEPLOYS: StoryApp = {
  id: "app_deploys",
  installId: "install_deploys",
  name: "Acme Deploys",
  iconAssetId: null,
};

const TRACKER: StoryApp = {
  id: "app_tracker",
  installId: "install_tracker",
  name: "Acme Tracker",
  iconAssetId: null,
};

const appOf = ({ installId }: Pick<AppInvocationRow, "installId">) =>
  installId === TRACKER.installId ? TRACKER : DEPLOYS;

interface DmAppAnswerOptions {
  readonly id: string;
  readonly at: number;
  readonly lines: ReadonlyArray<string>;
  readonly invocation: AppInvocationRow | null;
  readonly invoker?: DmStoryPerson;
  readonly app?: StoryApp;
  readonly replyTo?: DmStoryMessage;
}

export const dmAppAnswer = ({
  id,
  at,
  lines,
  invocation,
  invoker = DM_STORY_VIEWER,
  app = invocation === null ? DEPLOYS : appOf(invocation),
  replyTo,
}: DmAppAnswerOptions) => ({
  ...dmStoryMessage({ id, from: invoker, at, content: textContent(...lines), replyTo }),
  kind: "system" as const,
  systemData: {
    type: "app",
    appId: app.id,
    installId: app.installId,
    invocationId: invocation?.id ?? `${id}-run`,
  },
  appInvocationResult:
    invocation === null
      ? null
      : {
          id: invocation.id,
          kind: invocation.kind,
          name: invocation.name,
          installId: app.installId,
          optionsSummary: invocation.optionsSummary ?? null,
          invokerMemberId: invoker.id,
          invoker,
          targetMessageId: invocation.targetMessageId ?? null,
          app: { id: app.id, name: app.name, iconAssetId: app.iconAssetId },
        },
});

const minutesAgo = (minutes: number) => DM_STORY_NOW - minutes * MINUTE;

const FORM_TIMEOUT = dmStoryMessage({
  id: "dm-form-timeout",
  from: DM_STORY_PARTNER,
  at: minutesAgo(9),
  text: "The venue form keeps timing out on submit. Can someone file it?",
});

const run = (fields: Pick<AppInvocationRow, "id" | "kind" | "name"> & Partial<AppInvocationRow>) =>
  ({
    installId: DEPLOYS.installId,
    status: "Answered",
    createdAt: DM_STORY_NOW,
    optionsSummary: null,
    ...fields,
  }) satisfies AppInvocationRow;

export const DM_STORY_APP_ANSWERS: ReadonlyArray<DmStoryMessage> = [
  ...DM_STORY_THREAD.slice(0, 3),
  dmAppAnswer({
    id: "dm-app-deploy",
    at: minutesAgo(20),
    lines: ["api 4211 is live in production.", "The rollout finished in 3 minutes with no errors."],
    invocation: run({
      id: "dm-run-deploy",
      kind: "Command",
      name: "deploy",
      optionsSummary: "api · prod",
    }),
  }),
  dmStoryMessage({
    id: "dm-app-thanks",
    from: DM_STORY_PARTNER,
    at: minutesAgo(18),
    text: "Perfect, the booking page is fast again.",
  }),
  FORM_TIMEOUT,
  dmAppAnswer({
    id: "dm-app-issue",
    at: minutesAgo(8),
    lines: ["Filed ACME-212: Venue form times out on submit."],
    replyTo: FORM_TIMEOUT,
    invoker: DM_STORY_PARTNER,
    invocation: run({
      id: "dm-run-issue",
      kind: "MessageAction",
      name: "create-issue",
      installId: TRACKER.installId,
      targetMessageId: FORM_TIMEOUT.id,
    }),
  }),
  dmAppAnswer({
    id: "dm-app-orphan",
    at: minutesAgo(3),
    lines: ["web 1187 is live on staging."],
    invocation: null,
  }),
];

const pending = (fields: Pick<AppInvocationRow, "id" | "status"> & Partial<AppInvocationRow>) =>
  ({
    kind: "Command",
    name: "deploy",
    appId: DEPLOYS.id,
    installId: DEPLOYS.installId,
    partnerMemberId: DM_STORY_PARTNER.id,
    invokerMemberId: DM_STORY_VIEWER.id,
    options: { service: "api", env: "prod" },
    optionsSummary: "api · prod",
    createdAt: DM_STORY_NOW - 2000,
    expiresAt: null,
    app: { id: DEPLOYS.id, name: DEPLOYS.name, iconAssetId: null },
    blocks: [],
    ...fields,
  }) satisfies AppInvocationRow;

export const DM_STORY_OWN_RUNS: ReadonlyArray<AppInvocationRow> = [
  pending({ id: "dm-run-thinking", status: "Running" }),
];

export const DM_STORY_PARTNER_RUNS: ReadonlyArray<AppInvocationRow> = [
  pending({
    id: "dm-run-partner",
    status: "Deferred",
    visibility: "Public",
    partnerMemberId: DM_STORY_VIEWER.id,
    invokerMemberId: DM_STORY_PARTNER.id,
    invoker: DM_STORY_PARTNER,
    options: { service: "web", env: "staging" },
    optionsSummary: "web · staging",
    createdAt: DM_STORY_NOW - 1000,
  }),
];

interface DmAppRunsViewOptions {
  readonly own: ReadonlyArray<AppInvocationRow>;
  readonly partner: ReadonlyArray<AppInvocationRow>;
}

export const dmAppRunsViewFor =
  ({ own, partner }: DmAppRunsViewOptions) =>
  (queryName: string | undefined): StoryZeroView | undefined => {
    if (queryName === "people.meMember") return { current: DM_STORY_VIEWER, details: COMPLETE };
    if (queryName === "appInvocations.open") return { current: own, details: COMPLETE };
    if (queryName === "appInvocations.publicPending") {
      return { current: partner, details: COMPLETE };
    }

    return undefined;
  };
