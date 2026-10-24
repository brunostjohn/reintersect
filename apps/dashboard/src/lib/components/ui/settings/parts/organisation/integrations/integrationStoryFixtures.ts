import type {
  MyMcpConnectionsResult,
  WorkspaceAppInstallsResult,
  WorkspaceMcpConnectorsResult,
} from "@reintersect/zero";
import { presenceFixture } from "$lib/story/turnStateFixtures";

type StoryAppInstall = WorkspaceAppInstallsResult[number];

type StoryMcpConnector = WorkspaceMcpConnectorsResult[number];

type StoryMcpConnection = MyMcpConnectionsResult[number];

const ORGANIZATION_ID = "organization-story";
const DAY_MS = 24 * 60 * 60 * 1000;

export const STORY_INSTALLED_AT = Date.UTC(2026, 8, 28, 9, 0, 0);
export const STORY_SNAPSHOT_AT = Date.UTC(2026, 9, 3, 14, 30, 0);

const USER = {
  id: "user-ana",
  name: "Ana Ruiz",
  email: "ana@example.com",
  emailVerified: true,
  image: null,
  imageTransformedAt: null,
  createdAt: STORY_INSTALLED_AT,
  updatedAt: STORY_INSTALLED_AT,
  stripeCustomerId: null,
  role: null,
  banned: null,
  banReason: null,
  banExpires: null,
  twoFactorEnabled: null,
  normalizedEmail: null,
  firstName: "Ana",
  lastName: "Ruiz",
  productsUsed: [],
};

const MEMBER = {
  id: "member-ana",
  organizationId: ORGANIZATION_ID,
  userId: USER.id,
  role: "admin",
  subtitle: null,
  teamId: null,
  slug: null,
  timeZone: null,
  deactivated: false,
  agentInitiationsEnabled: true,
  setupChecklistDismissedAt: null,
  setupChecklistCompletedAt: null,
  setupSkippedItems: [],
  dndCallsRing: true,
  ...presenceFixture({ id: "member-ana", updatedAt: STORY_INSTALLED_AT }),
  sortName: "ana ruiz",
  createdAt: STORY_INSTALLED_AT,
  updatedAt: STORY_INSTALLED_AT,
  user: USER,
};

const HUBBLE_MANIFEST = {
  schemaVersion: 1,
  name: "Hubble",
  slug: "hubble",
  description: "Deploy previews and release gates for your team.",
  hosting: "reintersect",
  scopes: ["conversations:read", "replies:write", "blocks:write", "notifications:write"],
  egressHosts: ["api.hubble.dev"],
  domains: ["hubble.dev"],
  env: [],
  blocks: [
    {
      type: "deploy",
      title: "Deploy",
      insertable: true,
      reopenable: true,
      props: {},
      state: {},
      inputs: {},
      sections: [],
      actions: [
        {
          name: "promote",
          description: "Promote the preview to production.",
          hints: { readOnly: false, destructive: false, idempotent: false },
          scopes: [],
          agent: true,
        },
        {
          name: "rollback",
          description: "Roll production back to the previous release.",
          hints: { readOnly: false, destructive: true, idempotent: false },
          scopes: [],
          agent: false,
        },
        {
          name: "status",
          hints: { readOnly: true, destructive: false, idempotent: true },
          scopes: [],
          agent: true,
        },
      ],
    },
    {
      type: "release-gate",
      title: "Release gate",
      insertable: false,
      reopenable: false,
      props: {},
      state: {},
      inputs: {},
      sections: [],
      actions: [],
    },
  ],
  references: [
    {
      kind: "build",
      title: "Build",
      patterns: [{ id: "build", pattern: "https://hubble.dev/builds/:id" }],
      searchable: true,
      hasBlock: true,
    },
  ],
  messageActions: [{ id: "summarize-release", label: "Summarize release", context: "thread" }],
  events: ["decision.published", "call.recapReady"],
};

const versionOf = (number: number, manifest: typeof HUBBLE_MANIFEST) => ({
  id: `app-version-hubble-${number}`,
  appId: "app-hubble",
  number,
  manifest,
  manifestHash: `hash-${number}`,
  accessDigest: `digest-${number}`,
  bundleSha: null,
  compatDate: null,
  status: "Published" as const,
  createdVia: "Member" as const,
  createdByMemberId: null,
  githubRepository: null,
  githubRef: null,
  githubSha: null,
  createdAt: STORY_INSTALLED_AT,
  publishedAt: STORY_INSTALLED_AT,
});

const APP = {
  id: "app-hubble",
  slug: "hubble",
  name: "Hubble",
  description: "Deploy previews and release gates for your team.",
  iconAssetId: null,
  iconSetInCode: false,
  iconTransformedAt: null,
  organizationId: "organization-hubble",
  ownerMemberId: null,
  distribution: "Link" as const,
  hosting: "Hosted" as const,
  endpointUrl: null,
  clientId: "rei_app_hubble",
  redirectUris: [],
  createdAt: STORY_INSTALLED_AT,
  updatedAt: STORY_INSTALLED_AT,
  archivedAt: null,
  system: false,
  sourceRepositoryId: null,
};

export const STORY_APP_INSTALL = {
  id: "install-hubble",
  appId: APP.id,
  organizationId: ORGANIZATION_ID,
  kind: "Workspace",
  memberId: null,
  versionId: "app-version-hubble-4",
  pinnedVersionId: null,
  installedByMemberId: MEMBER.id,
  scopes: ["conversations:read", "replies:write", "blocks:write", "notifications:write"],
  status: "Active",
  deliveryFailingSince: null,
  deliveryDisabledAt: null,
  devSessionConnectedAt: null,
  revokedAt: null,
  createdAt: STORY_INSTALLED_AT,
  updatedAt: STORY_INSTALLED_AT,
  app: { ...APP, versions: versionOf(4, HUBBLE_MANIFEST) },
  version: versionOf(4, HUBBLE_MANIFEST),
  installedByMember: MEMBER,
} satisfies StoryAppInstall;

export const STORY_APP_INSTALL_REVIEW = {
  ...STORY_APP_INSTALL,
  status: "AwaitingReconsent",
  app: { ...APP, versions: versionOf(5, HUBBLE_MANIFEST) },
} satisfies StoryAppInstall;

export const STORY_APP_INSTALL_RETIRED = {
  ...STORY_APP_INSTALL,
  id: "install-pager",
  appId: "app-pager",
  status: "Suspended",
  app: { ...APP, id: "app-pager", slug: "pager", name: "Pager", versions: undefined },
} satisfies StoryAppInstall;

export const STORY_APP_INSTALL_PAUSED = {
  ...STORY_APP_INSTALL,
  id: "install-tally",
  appId: "app-tally",
  deliveryFailingSince: STORY_INSTALLED_AT + DAY_MS,
  deliveryDisabledAt: STORY_INSTALLED_AT + 4 * DAY_MS,
  app: { ...APP, id: "app-tally", slug: "tally", name: "Tally", versions: undefined },
} satisfies StoryAppInstall;

export const STORY_APP_INSTALL_BARE = {
  ...STORY_APP_INSTALL,
  id: "install-clock",
  appId: "app-clock",
  scopes: [],
  app: {
    ...APP,
    id: "app-clock",
    slug: "clock",
    name: "World clock",
    description: null,
    versions: undefined,
  },
  version: versionOf(1, {
    ...HUBBLE_MANIFEST,
    scopes: [],
    egressHosts: [],
    domains: [],
    events: [],
    blocks: [],
    references: [],
    messageActions: [],
  }),
} satisfies StoryAppInstall;

const SCHEMA = { type: "object" };
const READ_ONLY = { readOnly: true, destructive: false };
const WRITES = { readOnly: false, destructive: false };
const DESTRUCTIVE = { readOnly: false, destructive: true };

const SEARCH_ISSUES = {
  name: "search_issues",
  title: "Search issues",
  description: "Find issues by text, label or assignee.",
  inputSchema: SCHEMA,
  annotations: { readOnlyHint: true, openWorldHint: false },
  consented: READ_ONLY,
  approval: "default",
};

const CREATE_ISSUE = {
  name: "create_issue",
  title: "Create issue",
  description: "Open a new issue in a team.",
  inputSchema: SCHEMA,
  annotations: { readOnlyHint: false, destructiveHint: false },
  consented: WRITES,
  approval: "default",
};

const UPDATE_ISSUE = {
  name: "update_issue",
  title: "Update issue",
  inputSchema: SCHEMA,
  annotations: { readOnlyHint: false, destructiveHint: false },
  consented: WRITES,
  approval: "never",
};

const DELETE_ISSUE = {
  name: "delete_issue",
  title: "Delete issue",
  description: "Permanently delete an issue and its comments.",
  inputSchema: SCHEMA,
  annotations: { readOnlyHint: false },
  consented: DESTRUCTIVE,
  approval: "default",
};

const ARCHIVE_PROJECT = {
  name: "archive_project",
  title: "Archive project",
  inputSchema: SCHEMA,
  annotations: { readOnlyHint: false, destructiveHint: false },
  consented: null,
  approval: "default",
};

export const STORY_TOOLS = [SEARCH_ISSUES, CREATE_ISSUE, UPDATE_ISSUE, DELETE_ISSUE];

export const STORY_TOOLS_CHANGED = [
  SEARCH_ISSUES,
  { ...CREATE_ISSUE, consented: READ_ONLY },
  UPDATE_ISSUE,
  { ...DELETE_ISSUE, consented: WRITES },
  ARCHIVE_PROJECT,
];

export const STORY_CONNECTOR = {
  id: "connector-linear",
  organizationId: ORGANIZATION_ID,
  appId: null,
  slug: "linear",
  name: "Linear",
  url: "https://mcp.linear.app/mcp",
  resource: "https://mcp.linear.app/mcp",
  issuer: "https://linear.app",
  registrationMode: "Cimd",
  staticClientId: null,
  scopesSupported: ["read", "write"],
  toolSnapshot: STORY_TOOLS,
  toolSnapshotAt: STORY_SNAPSHOT_AT,
  ttlMs: null,
  era: "Modern",
  discoverResult: null,
  allowlist: ["search_issues", "create_issue", "delete_issue"],
  status: "Active",
  createdByMemberId: MEMBER.id,
  createdAt: STORY_INSTALLED_AT,
  updatedAt: STORY_SNAPSHOT_AT,
  app: undefined,
} satisfies StoryMcpConnector;

export const STORY_CONNECTOR_REVIEW = {
  ...STORY_CONNECTOR,
  status: "AwaitingReconsent",
  toolSnapshot: STORY_TOOLS_CHANGED,
} satisfies StoryMcpConnector;

export const STORY_CONNECTOR_OFF = {
  ...STORY_CONNECTOR,
  id: "connector-notion",
  slug: "notion",
  name: "Notion",
  url: "https://mcp.notion.com/mcp",
  issuer: "https://mcp.notion.com",
  status: "Disabled",
} satisfies StoryMcpConnector;

export const STORY_CONNECTOR_NEW = {
  ...STORY_CONNECTOR,
  id: "connector-sentry",
  slug: "sentry",
  name: "Sentry",
  url: "https://mcp.sentry.dev/mcp",
  issuer: "https://mcp.sentry.dev",
  registrationMode: "Dcr",
  toolSnapshot: [],
  toolSnapshotAt: null,
  allowlist: [],
} satisfies StoryMcpConnector;

export const STORY_CONNECTOR_LOOKALIKE = {
  ...STORY_CONNECTOR_NEW,
  id: "connector-lookalike",
  slug: "linear-2",
  name: "Linear",
  url: "https://mcp.linear-app.com/mcp",
  issuer: "https://linear.app",
} satisfies StoryMcpConnector;

export const STORY_CONNECTOR_APP = {
  ...STORY_CONNECTOR,
  id: "connector-hubble",
  appId: APP.id,
  slug: "hubble",
  name: "Hubble tools",
  url: "https://hubble.dev/mcp",
  app: APP,
} satisfies StoryMcpConnector;

export const STORY_CONNECTION = {
  id: "connection-linear",
  connectorId: STORY_CONNECTOR.id,
  memberId: "member-story",
  grantedScopes: ["read", "write"],
  tokenExpiresAt: null,
  refreshFailedAt: null,
  createdAt: STORY_SNAPSHOT_AT,
  updatedAt: STORY_SNAPSHOT_AT,
  connector: STORY_CONNECTOR,
} satisfies StoryMcpConnection;

export const STORY_CONNECTION_EXPIRED = {
  ...STORY_CONNECTION,
  refreshFailedAt: STORY_SNAPSHOT_AT + DAY_MS,
} satisfies StoryMcpConnection;
