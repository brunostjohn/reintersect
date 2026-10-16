// i18n-ignore-file: story fixtures stand in for app answers, app names and people
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { AppInvocationRow } from "$lib/components/circleChat/apps/invocations/types";
import type { MessageSource } from "$lib/components/circleChat/rowSources";
import type { IntegrationManifestMessageAction } from "$lib/components/editor/adapters/integrationManifest";
import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
import type { ActorSource } from "$lib/identity/actorIdentity";
import type { FakeStreamRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { Option } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  entryIdOf,
  messageEntry,
  messageSource,
  PLAYGROUND_TEAM_ID,
} from "$lib/story/chatPlayground/chatRowFixtures";

export type AppActionStoryState = "loading" | "error" | "empty" | "populated";

export type AppActionStoryScene = "mix" | "others" | "answering";

const TRACKER = { installId: "install_tracker", appId: "app_tracker", name: "Acme Tracker" };

const DEPLOYS = { installId: "install_deploys", appId: "app_deploys", name: "Acme Deploys" };

const MINUTE_MS = 60_000;

export const APP_ACTION_ANSWERING_ID = "invocation-answering";

export const APP_ACTION_ANSWER_ID = "app-answer-answering";

export const APP_ACTION_CIRCLE_ME = {
  id: "member-theo",
  userId: "user-theo",
  user: { id: "user-theo", name: "Theo Lindqvist", firstName: "Theo", lastName: "Lindqvist" },
};

export const APP_ACTION_SAM = {
  id: "member-sam",
  userId: "user-sam",
  user: { id: "user-sam", name: "Sam Rivera", firstName: "Sam", lastName: "Rivera" },
};

const installed = (
  app: typeof TRACKER,
  messageActions: ReadonlyArray<IntegrationManifestMessageAction>,
): InstalledIntegrationApp => ({
  ...app,
  slug: app.appId,
  iconAssetId: null,
  dev: false,
  versionId: `${app.appId}-v1`,
  manifest: Option.some({ blocks: [], references: [], messageActions, commands: [], events: [] }),
});

export const APP_ACTION_STORY_APPS: ReadonlyArray<InstalledIntegrationApp> = [
  installed(TRACKER, [
    { id: "create-issue", label: "Create issue" },
    { id: "link-issue", label: "Link to an issue", context: "thread" },
  ]),
  installed(DEPLOYS, [
    { id: "release-notes", label: "Draft release notes", context: "conversation" },
  ]),
];

const appRow = (app: typeof TRACKER) => ({ id: app.appId, name: app.name, iconAssetId: null });

type InvocationFields = Pick<AppInvocationRow, "id" | "kind" | "name" | "status" | "createdAt"> &
  Partial<AppInvocationRow>;

const run = (fields: InvocationFields): AppInvocationRow => ({
  appId: TRACKER.appId,
  installId: TRACKER.installId,
  expiresAt: null,
  app: appRow(TRACKER),
  blocks: [],
  ...fields,
});

const deploy = (fields: InvocationFields): AppInvocationRow =>
  run({
    appId: DEPLOYS.appId,
    installId: DEPLOYS.installId,
    app: appRow(DEPLOYS),
    options: { service: "api", env: "prod" },
    optionsSummary: "api · prod",
    ...fields,
  });

export type AppActionTargetField = "targetCommentId" | "targetMessageId";

export interface AppActionAnchors {
  readonly target: string;
  readonly field: AppActionTargetField;
  readonly viewerId: string;
  readonly now: number;
}

export const appActionInvocations = ({ target, field, viewerId, now }: AppActionAnchors) => [
  run({
    id: "invocation-failed",
    kind: "MessageAction",
    name: "create-issue",
    status: "Failed",
    failureReason: "timeout",
    invokerMemberId: viewerId,
    [field]: target,
    createdAt: now - 6 * MINUTE_MS,
  }),
  deploy({
    id: "invocation-command-private",
    kind: "Command",
    name: "status",
    status: "Answered",
    visibility: "Private",
    options: {},
    optionsSummary: null,
    invokerMemberId: viewerId,
    privateContent: plainTextDoc("api is healthy. Last deploy went out 12 minutes ago."),
    expiresAt: now + 60 * MINUTE_MS,
    createdAt: now - 5 * MINUTE_MS,
  }),
  run({
    id: "invocation-running",
    kind: "MessageAction",
    name: "link-issue",
    status: "Running",
    invokerMemberId: viewerId,
    [field]: target,
    createdAt: now - 3000,
  }),
  deploy({
    id: "invocation-command",
    kind: "Command",
    name: "deploy",
    status: "Running",
    invokerMemberId: viewerId,
    createdAt: now - 1000,
  }),
];

export const sharedInvocations = (now: number): ReadonlyArray<AppInvocationRow> => [
  deploy({
    id: "invocation-shared",
    kind: "Command",
    name: "deploy",
    status: "Deferred",
    visibility: "Public",
    options: { service: "web", env: "staging" },
    optionsSummary: "web · staging",
    invokerMemberId: APP_ACTION_SAM.id,
    invoker: APP_ACTION_SAM,
    createdAt: now - 2000,
  }),
];

interface AnsweringOptions extends Pick<AppActionAnchors, "viewerId" | "now"> {
  readonly place: Pick<AppInvocationRow, "teamId" | "partnerMemberId">;
}

export const answeringInvocation = ({ viewerId, now, place }: AnsweringOptions) =>
  deploy({
    id: APP_ACTION_ANSWERING_ID,
    kind: "Command",
    name: "deploy",
    status: "Running",
    invokerMemberId: viewerId,
    createdAt: now - 1000,
    ...place,
  });

const DEPLOYS_ACTOR: ActorSource = {
  id: "actor-acme-deploys",
  kind: "app",
  appInstall: { app: appRow(DEPLOYS) },
};

interface AnswerEntryOptions {
  readonly id: string;
  readonly text: string;
  readonly at: number;
  readonly invocation: AppInvocationRow;
  readonly invoker: NonNullable<AppInvocationRow["invoker"]>;
}

export const appAnswerEntry = ({ id, text, at, invocation, invoker }: AnswerEntryOptions) => {
  const message: MessageSource = {
    ...messageSource({
      id,
      person: { id: "acme-deploys", name: DEPLOYS.name, kind: "member" },
      text,
      createdAt: at,
      postId: null,
      filing: "pending",
    }),
    authorId: DEPLOYS_ACTOR.id,
    author: DEPLOYS_ACTOR,
    appInvocationResult: {
      id: invocation.id,
      kind: invocation.kind,
      name: invocation.name,
      installId: invocation.installId,
      optionsSummary: invocation.optionsSummary ?? null,
      invokerMemberId: invoker.id,
      invoker,
    },
  };

  return messageEntry(entryIdOf(at, id), message) satisfies FakeStreamRow;
};

interface AppActionViewOptions {
  readonly state: AppActionStoryState;
  readonly own: ReadonlyArray<AppInvocationRow>;
  readonly shared: ReadonlyArray<AppInvocationRow>;
  readonly me: unknown;
}

const INVOCATION_QUERIES: ReadonlySet<string> = new Set([
  "appInvocations.open",
  "appInvocations.publicPending",
]);

export const appActionViewFor =
  ({ state, own, shared, me }: AppActionViewOptions) =>
  (queryName: string | undefined): StoryZeroView | undefined => {
    if (queryName === "circles.findBySlug") {
      return { current: { id: PLAYGROUND_TEAM_ID, external: false }, details: COMPLETE };
    }
    if (queryName === "people.meMember") return { current: me, details: COMPLETE };
    if (queryName === undefined || !INVOCATION_QUERIES.has(queryName)) return undefined;
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: queryName === "appInvocations.open" ? own : shared, details: COMPLETE };
  };
