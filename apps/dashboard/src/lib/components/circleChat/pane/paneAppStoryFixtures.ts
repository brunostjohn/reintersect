// i18n-ignore-file: story fixtures stand in for app answers and app names
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { AppInvocationRow } from "$lib/components/circleChat/apps/invocations/types";
import type { AppActionStoryState } from "$lib/components/circleChat/chat/chatAppActionStoryFixtures";
import type { ActorSource } from "$lib/identity/actorIdentity";
import type { StoryViewFor } from "./paneStoryViews";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  entryIdOf,
  memberIdOf,
  memberRow,
  messageSource,
  PLAYGROUND_TEAM_ID,
  postIdOf,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { personIn, storyEvents } from "./paneStoryFixtures";
import { DISCUSSING, STORY_NOW } from "./paneStorySpecs";
import { BACKEND_CARDS, decodeStoryArgs, page, paneViewFor, view } from "./paneStoryViews";
import { paneEventTime } from "./paneTimeline";

const MINUTE = 60_000;

const OPENED_AT = Date.now();

const INVOKER = personIn(DISCUSSING.script, "kai");

const DEPLOYS = { id: "app_deploys", name: "Acme Deploys", iconAssetId: null };

const DEPLOYS_INSTALL = "install_deploys";

const DEPLOYS_ACTOR: ActorSource = {
  id: "actor-acme-deploys",
  kind: "app",
  appInstall: { app: DEPLOYS },
};

const ANSWER_ID = "app-answer-deploy";

export const PANE_APP_POST_ID = postIdOf(DISCUSSING.key);

const conversationEvents = storyEvents(DISCUSSING);

const answeredAt =
  Option.match(Array.last(conversationEvents), {
    onNone: () => STORY_NOW,
    onSome: paneEventTime,
  }) + MINUTE;

const answerId = deterministicUlid(answeredAt, ANSWER_ID);

const answerEvent = {
  id: answerId,
  kind: "reply",
  rootPostId: PANE_APP_POST_ID,
  parentId: null,
  sortPath: answerId,
  replyId: ANSWER_ID,
  actorMemberId: null,
  reply: {
    ...messageSource({
      id: ANSWER_ID,
      person: INVOKER,
      text: "api 4211 is live in production. The rollout finished in 3 minutes with no errors.",
      createdAt: answeredAt,
      postId: PANE_APP_POST_ID,
      filing: "explicit",
    }),
    authorId: DEPLOYS_ACTOR.id,
    author: DEPLOYS_ACTOR,
    appInvocationResult: {
      id: "pane-deploy-done",
      kind: "Command",
      name: "deploy",
      installId: DEPLOYS_INSTALL,
      optionsSummary: "api · prod",
      invokerMemberId: memberIdOf(INVOKER.id),
      invoker: memberRow(INVOKER),
      app: DEPLOYS,
    },
    updatedAt: answeredAt,
    streamEntry: { id: entryIdOf(answeredAt, ANSWER_ID) },
    subscribers: [],
  },
};

const PANE_APP_EVENTS = [...conversationEvents, answerEvent];

const JUNO = memberRow(personIn(DISCUSSING.script, "juno"));

const invocation = (
  fields: Pick<AppInvocationRow, "id" | "name" | "status"> & Partial<AppInvocationRow>,
): AppInvocationRow => ({
  kind: "Command" as const,
  appId: DEPLOYS.id,
  installId: DEPLOYS_INSTALL,
  teamId: PLAYGROUND_TEAM_ID,
  postId: PANE_APP_POST_ID,
  createdAt: OPENED_AT,
  expiresAt: null,
  app: DEPLOYS,
  blocks: [],
  ...fields,
});

const PANE_APP_INVOCATIONS = [
  invocation({
    id: "pane-status",
    name: "status",
    status: "Answered",
    visibility: "Private",
    expiresAt: OPENED_AT + 60 * MINUTE,
    privateContent: plainTextDoc("web is healthy on staging. Last deploy went out 12 minutes ago."),
    createdAt: OPENED_AT - 4 * MINUTE,
  }),
  invocation({
    id: "pane-deploy",
    name: "deploy",
    status: "Running",
    options: { service: "web", env: "staging" },
    optionsSummary: "web · staging",
  }),
  invocation({
    id: "stream-deploy",
    name: "deploy",
    status: "Running",
    postId: null,
    options: { service: "api", env: "prod" },
    optionsSummary: "api · prod",
  }),
];

const PANE_SHARED_INVOCATIONS = [
  invocation({
    id: "pane-shared-deploy",
    name: "deploy",
    status: "Deferred",
    visibility: "Public",
    invokerMemberId: JUNO.id,
    invoker: JUNO,
    options: { service: "web", env: "prod" },
    optionsSummary: "web · prod",
    createdAt: OPENED_AT - 2000,
  }),
];

export type PaneAppScene = "mix" | "others";

const invocationsView = (
  state: AppActionStoryState,
  rows: ReadonlyArray<AppInvocationRow>,
): StoryZeroView => {
  if (state === "loading") return { current: undefined, details: UNKNOWN };
  if (state === "error") return { current: undefined, details: ERRORED };

  return { current: state === "empty" ? [] : rows, details: COMPLETE };
};

const conversationView = (queryName: string | undefined, args: unknown) => {
  const decoded = Option.getOrUndefined(decodeStoryArgs(args));

  if (decoded?.postId !== PANE_APP_POST_ID) return undefined;
  if (queryName === "circleChat.paneEvents") return view(page(PANE_APP_EVENTS, args));
  if (queryName !== "circleChat.paneEvent") return undefined;

  return view(
    PANE_APP_EVENTS.find(({ id, replyId }) => id === decoded.rowKey || replyId === decoded.rowKey),
  );
};

const ME = memberRow(INVOKER);

const INVOCATION_ROWS = {
  mix: { own: PANE_APP_INVOCATIONS, shared: PANE_SHARED_INVOCATIONS },
  others: { own: [], shared: PANE_SHARED_INVOCATIONS },
} as const;

export const paneAppViewFor = (state: AppActionStoryState, scene: PaneAppScene): StoryViewFor => {
  const base = paneViewFor({ state: "ready", cards: BACKEND_CARDS });
  const rows = INVOCATION_ROWS[scene];

  return (queryName, args) => {
    if (queryName === "appInvocations.open") return invocationsView(state, rows.own);
    if (queryName === "appInvocations.publicPending") return invocationsView(state, rows.shared);
    if (queryName === "people.meMember") return { current: ME, details: COMPLETE };

    return conversationView(queryName, args) ?? base(queryName, args);
  };
};
