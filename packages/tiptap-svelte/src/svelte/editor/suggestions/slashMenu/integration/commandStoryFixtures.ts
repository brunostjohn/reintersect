import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import type {
  IntegrationCommandApp,
  IntegrationCommandOption,
  IntegrationSearchResult,
  IntegrationSlashAdapter,
  IntegrationSlashApp,
  IntegrationSlashCommand,
} from "./types.ts";
import { STORY_APP_ICON_URL } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const TRACKER_ICON_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%2316a34a'/><circle cx='16' cy='16' r='7' fill='none' stroke='white' stroke-width='3'/></svg>";

export const STORY_TRACKER_ICON_URL = `data:image/svg+xml;utf8,${TRACKER_ICON_SVG}`;

export const STORY_SERVICE: IntegrationCommandOption = {
  name: "service",
  description: "The service to ship",
  type: "string",
  required: true,
};

export const STORY_ENV: IntegrationCommandOption = {
  name: "env",
  description: "Where it goes",
  type: "choice",
  required: true,
  choices: [
    { value: "prod", label: "Production" },
    { value: "staging", label: "Staging" },
    { value: "preview", label: "Preview" },
  ],
};

export const STORY_REPLICAS: IntegrationCommandOption = {
  name: "replicas",
  description: "How many copies to run",
  type: "integer",
  required: false,
};

export const STORY_NOTIFY: IntegrationCommandOption = {
  name: "notify",
  description: "Who hears about it once the deploy finishes, beyond the people already watching",
  type: "member",
  required: false,
};

export const STORY_DEPLOYMENT: IntegrationCommandOption = {
  name: "deployment",
  description: "The deployment to roll back",
  type: "appObject",
  required: true,
  objectKind: "deployment",
};

export const STORY_DEPLOY: IntegrationSlashCommand = {
  name: "deploy",
  description: "Ship a service to an environment",
  options: [STORY_SERVICE, STORY_ENV, STORY_REPLICAS, STORY_NOTIFY],
};

export const STORY_LOGS: IntegrationSlashCommand = {
  name: "logs",
  description: "Show the latest logs for a service",
  options: [
    { ...STORY_SERVICE, required: false },
    { name: "lines", description: "How many lines to show", type: "integer", required: false },
  ],
};

export const STORY_COMMAND_APP: IntegrationCommandApp = {
  appId: "app_story",
  installId: "install_story",
  slug: "acme",
  name: "Acme Deploys",
  iconUrl: STORY_APP_ICON_URL,
  dev: false,
  commands: [
    STORY_DEPLOY,
    { name: "status", description: "Show what is live right now", options: [] },
    { name: "rollback", description: "Roll a deployment back", options: [STORY_DEPLOYMENT] },
    STORY_LOGS,
  ],
};

export const STORY_TRACKER_APP: IntegrationCommandApp = {
  appId: "app_tracker",
  installId: "install_tracker",
  slug: "tracker",
  name: "Tracker",
  iconUrl: STORY_TRACKER_ICON_URL,
  dev: false,
  commands: [
    {
      name: "issue",
      description: "File an issue from this conversation",
      options: [
        { name: "title", description: "What went wrong", type: "string", required: true },
        { name: "assignee", description: "Who picks it up", type: "member", required: false },
      ],
    },
    { name: "triage", description: "List the issues waiting on triage", options: [] },
  ],
};

export const STORY_LONG_APP: IntegrationCommandApp = {
  appId: "app_long",
  installId: "install_long",
  slug: "platform",
  name: "Platform Reliability Toolkit for Production Incidents",
  iconUrl: STORY_APP_ICON_URL,
  dev: true,
  commands: [
    {
      name: "rollback-production-deployment",
      description:
        "Roll the latest production deployment back to the last healthy build and page whoever is on call",
      options: [
        STORY_DEPLOYMENT,
        { ...STORY_ENV, name: "target-environment-name" },
        { ...STORY_NOTIFY, name: "also-notify-these-people" },
        { ...STORY_REPLICAS, name: "replica-count-after-rollback" },
        { name: "reason", description: "Why", type: "string", required: false },
      ],
    },
  ],
};

export const STORY_BLOCK_APP: IntegrationSlashApp = {
  appId: "app_story",
  installId: "install_story",
  slug: "acme",
  name: "Acme Deploys",
  iconUrl: STORY_APP_ICON_URL,
  dev: false,
  blocks: [
    { type: "go-no-go", title: "Go or no go", needsInput: true },
    { type: "deploy-checklist", title: "Deploy checklist", needsInput: false },
  ],
  kinds: [{ kind: "deployment", title: "Deployments", hasBlock: true }],
};

export const STORY_PEOPLE: MentionSuggestionItem[] = [
  { id: "member-reina", type: "person", text: "Reina Okafor", subtitle: "Design systems" },
  { id: "member-ada", type: "person", text: "Ada Lovelace", subtitle: "Platform" },
];

const STORY_DEPLOYMENTS: ReadonlyArray<IntegrationSearchResult> = [
  {
    url: "https://deploy.acme.dev/web/4211",
    title: "web · production rollout 4211 for the checkout redesign and the new pricing page",
    subtitle: "Started by Fabia",
    status: { state: "running", label: "Rolling out" },
  },
  { url: "https://deploy.acme.dev/web/4208", title: "web · canary 4208" },
];

export type CommandStorySearch = "results" | "loading" | "failed";

export const storyCommandAdapter = (search: CommandStorySearch): IntegrationSlashAdapter => ({
  apps: [STORY_BLOCK_APP],
  insertBlock: () => Promise.resolve(undefined),
  resolveReference: () => Promise.resolve(undefined),
  searchQueryOptions: ({ query }) => ({
    queryKey: ["storybook-command-objects", search, query],
    queryFn: () => {
      if (search === "loading") return new Promise<never>(() => undefined);
      if (search === "failed") return Promise.reject(new Error("Fixture failure"));

      return Promise.resolve(STORY_DEPLOYMENTS);
    },
    retry: false,
    gcTime: 0,
  }),
});
