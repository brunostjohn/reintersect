import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import type {
  IntegrationCommandApp,
  IntegrationCommandPick,
  IntegrationCommandValue,
  IntegrationSlashAdapter,
  IntegrationSlashCommand,
  MentionAdapter,
} from "@reintersect/tiptap-svelte";
import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
import { Option } from "effect";

export type CommandStoryScenario =
  | "empty"
  | "choosing"
  | "filled"
  | "rejected"
  | "optional"
  | "searching";

const ICON_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%233559d4'/><path d='M9 20.5 16 9l7 11.5h-4.2L16 15.6l-2.8 4.9z' fill='white'/></svg>";

const TRACKER_ICON_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%2316a34a'/><circle cx='16' cy='16' r='7' fill='none' stroke='white' stroke-width='3'/></svg>";

const PEOPLE: ReadonlyArray<MentionSuggestionItem> = [
  { id: "member-ada", type: "person", text: "Ada Lovelace", subtitle: "Platform" },
  { id: "member-reina", type: "person", text: "Reina Okafor", subtitle: "Design systems" },
];

const DEPLOY: IntegrationSlashCommand = {
  name: "deploy",
  description: "Ship a service to an environment",
  options: [
    { name: "service", description: "The service to ship", type: "string", required: true },
    {
      name: "env",
      description: "Where it goes",
      type: "choice",
      required: true,
      choices: [
        { value: "prod", label: "Production" },
        { value: "staging", label: "Staging" },
      ],
    },
    { name: "replicas", description: "How many copies", type: "integer", required: false },
    { name: "notify", description: "Who hears about it", type: "member", required: false },
  ],
};

const ROLLBACK: IntegrationSlashCommand = {
  name: "rollback",
  description: "Roll a deployment back",
  options: [
    {
      name: "deployment",
      description: "The deployment to roll back",
      type: "appObject",
      required: true,
      objectKind: "deployment",
    },
  ],
};

export const STORY_COMMAND_APP: IntegrationCommandApp = {
  appId: "app-acme",
  installId: "install-acme",
  slug: "acme",
  name: "Acme Deploys",
  iconUrl: `data:image/svg+xml;utf8,${ICON_SVG}`,
  dev: false,
  commands: [DEPLOY, ROLLBACK],
};

const TRACKER_APP: IntegrationCommandApp = {
  appId: "app-tracker",
  installId: "install-tracker",
  slug: "tracker",
  name: "Tracker",
  iconUrl: `data:image/svg+xml;utf8,${TRACKER_ICON_SVG}`,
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

const installOf = (app: IntegrationCommandApp): InstalledIntegrationApp => ({
  appId: app.appId,
  slug: app.slug,
  name: app.name,
  iconAssetId: null,
  iconUrl: app.iconUrl,
  installId: app.installId,
  dev: app.dev,
  versionId: `${app.installId}-v1`,
  manifest: Option.some({
    blocks: [],
    references: [],
    messageActions: [],
    commands: app.commands,
    events: [],
  }),
});

export const STORY_COMMAND_INSTALLS = [installOf(STORY_COMMAND_APP), installOf(TRACKER_APP)];

export const storyCommandPick = (scenario: CommandStoryScenario): IntegrationCommandPick => ({
  app: STORY_COMMAND_APP,
  command: scenario === "searching" ? ROLLBACK : DEPLOY,
});

const FILLED = {
  service: "api",
  env: "prod",
  notify: { kind: "member", memberId: "member-ada", name: "Ada Lovelace" },
} as const;

export const STORY_COMMAND_VALUES: Readonly<
  Record<CommandStoryScenario, Readonly<Record<string, IntegrationCommandValue>>>
> = {
  empty: {},
  choosing: { service: "api" },
  filled: FILLED,
  rejected: FILLED,
  optional: { service: "api", env: "prod" },
  searching: {},
};

export const storyCommandMentions: MentionAdapter = {
  getDefaultItems: () => ({ items: [...PEOPLE], loading: false }),
  search: (query, options) =>
    Promise.resolve(
      PEOPLE.filter(
        ({ text, type }) =>
          (options?.types?.includes(type) ?? true) &&
          text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
      ),
    ),
};

export const storyCommandSearch: IntegrationSlashAdapter = {
  apps: [],
  insertBlock: () => Promise.resolve(undefined),
  resolveReference: () => Promise.resolve(undefined),
  searchQueryOptions: ({ query }) => ({
    queryKey: ["storybook-command-search", query],
    queryFn: () => new Promise<never>(() => undefined),
    retry: false,
  }),
};
