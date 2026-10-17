import type { AppDeliveriesPage, AppEnvVar, AppRuntimeLogEntry } from "./types";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const NOW = Date.UTC(2026, 9, 4, 14, 30);

export const STORY_APP_ID = "app-story";

const STORY_ORG_ID = "organization-story";
const OWNER_ID = "member-story";
const TEAMMATE_ID = "member-theo";

export const STORY_MEMBERS = [
  { id: OWNER_ID, user: { name: "Maya Chen" } },
  { id: TEAMMATE_ID, user: { name: "Theo Park" } },
];

const STORY_BLOCK = {
  reopenable: false,
  props: {},
  state: {},
  inputs: {},
  sections: [],
  actions: [],
};

const manifest = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  name: "Release Gate",
  slug: "release-gate",
  hosting: "reintersect",
  scopes: ["replies:write", "blocks:write", "decisions:read"],
  egressHosts: ["api.vercel.com", "*.linear.app"],
  domains: ["deploys.acme.dev"],
  env: [
    { key: "VERCEL_TOKEN", secret: true, required: true },
    { key: "SLACK_WEBHOOK_URL", secret: true, required: true },
    { key: "REGION", secret: false, required: false },
  ],
  blocks: [
    { ...STORY_BLOCK, type: "go-no-go", title: "Go / no-go", insertable: true },
    { ...STORY_BLOCK, type: "deploy-status", title: "Deploy status", insertable: false },
  ],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "deployment", pattern: "https://deploys.acme.dev/:team/:deployment" }],
      searchable: true,
      hasBlock: false,
    },
  ],
  messageActions: [{ id: "promote", label: "Promote to production" }],
  events: ["decision.published", "app.installed"],
  ...overrides,
});

const version = (number: number, fields: Record<string, unknown>) => ({
  id: `version-${number}`,
  appId: STORY_APP_ID,
  number,
  manifest: manifest(),
  manifestHash: `hash-${number}`,
  accessDigest: `digest-${number}`,
  bundleSha: `${number}a4c9e0f1b2d3`,
  compatDate: "2026-10-01",
  status: "Superseded",
  createdVia: "Member",
  createdByMemberId: OWNER_ID,
  githubRepository: null,
  githubRef: null,
  githubSha: null,
  createdAt: NOW - (5 - number) * DAY_MS,
  publishedAt: NOW - (5 - number) * DAY_MS,
  ...fields,
});

export const STORY_VERSIONS = [
  version(4, {
    status: "Preview",
    createdVia: "GithubOidc",
    createdByMemberId: null,
    githubRepository: "acme/release-gate",
    githubRef: "refs/pull/42/merge",
    githubSha: "9f1c2e7a8b3d4c5e",
    publishedAt: null,
    createdAt: NOW - 2 * HOUR_MS,
  }),
  version(3, {
    status: "Published",
    createdVia: "GithubOidc",
    createdByMemberId: null,
    githubRepository: "acme/release-gate",
    githubRef: "refs/heads/main",
    githubSha: "4be81d09c2f7aa13",
  }),
  version(2, { createdByMemberId: TEAMMATE_ID }),
  version(1, {}),
];

const BASE_APP = {
  id: STORY_APP_ID,
  slug: "release-gate",
  name: "Release Gate",
  description: "Go or no-go checks before every production deploy.",
  iconAssetId: null,
  iconSetInCode: false,
  iconTransformedAt: null,
  organizationId: STORY_ORG_ID,
  ownerMemberId: OWNER_ID,
  distribution: "Link",
  hosting: "Hosted",
  endpointUrl: null,
  clientId: "rac_7f3k2m9q4xw8",
  redirectUris: [
    "https://release-gate.acme.dev/oauth/callback",
    "http://localhost:5173/oauth/callback",
  ],
  createdAt: NOW - 20 * DAY_MS,
  updatedAt: NOW - DAY_MS,
  archivedAt: null,
};

export const STORY_APP = {
  ...BASE_APP,
  versions: STORY_VERSIONS,
  domains: [
    {
      id: "domain-1",
      appId: STORY_APP_ID,
      domain: "deploys.acme.dev",
      method: "DnsTxt",
      token: "k3J9wQm2Lx8vR4tN6pZa1cYe",
      verifiedAt: NOW - 5 * DAY_MS,
      lastCheckedAt: NOW - 5 * DAY_MS,
      createdAt: NOW - 6 * DAY_MS,
      updatedAt: NOW - 5 * DAY_MS,
    },
    {
      id: "domain-2",
      appId: STORY_APP_ID,
      domain: "status.acme.dev",
      method: "DnsTxt",
      token: "Hq7Ve2Bn9Ks4Wd1Xf6Gm3Jt8",
      verifiedAt: null,
      lastCheckedAt: NOW - 12 * MINUTE_MS,
      createdAt: NOW - HOUR_MS,
      updatedAt: NOW - 12 * MINUTE_MS,
    },
  ],
  githubTrusts: [
    {
      id: "trust-1",
      appId: STORY_APP_ID,
      repository: "acme/release-gate",
      repositoryId: "4242",
      ref: "refs/heads/main",
      environment: "production",
      createdAt: NOW - 10 * DAY_MS,
    },
    {
      id: "trust-2",
      appId: STORY_APP_ID,
      repository: "acme/release-gate",
      repositoryId: "4242",
      ref: null,
      environment: null,
      createdAt: NOW - 9 * DAY_MS,
    },
  ],
  installs: [
    {
      id: "install-workspace",
      appId: STORY_APP_ID,
      organizationId: STORY_ORG_ID,
      kind: "Workspace",
      memberId: null,
      member: undefined,
      versionId: "version-3",
      pinnedVersionId: null,
      installedByMemberId: TEAMMATE_ID,
      scopes: ["replies:write", "blocks:write", "decisions:read"],
      status: "Active",
      deliveryFailingSince: null,
      deliveryDisabledAt: null,
      devSessionConnectedAt: null,
      revokedAt: null,
      createdAt: NOW - 8 * DAY_MS,
      updatedAt: NOW - DAY_MS,
    },
    {
      id: "install-dev",
      appId: STORY_APP_ID,
      organizationId: STORY_ORG_ID,
      kind: "DevMember",
      memberId: OWNER_ID,
      member: { id: OWNER_ID, user: { name: "Maya Chen" } },
      versionId: "version-4",
      pinnedVersionId: null,
      installedByMemberId: OWNER_ID,
      scopes: ["replies:write", "blocks:write"],
      status: "Active",
      deliveryFailingSince: NOW - 4 * DAY_MS,
      deliveryDisabledAt: NOW - DAY_MS,
      devSessionConnectedAt: null,
      revokedAt: null,
      createdAt: NOW - 3 * DAY_MS,
      updatedAt: NOW - DAY_MS,
    },
  ],
};

export const STORY_SELF_HOSTED_APP = {
  ...STORY_APP,
  id: "app-self-hosted",
  slug: "linear-triage",
  name: "Linear Triage",
  description: null,
  hosting: "SelfHosted",
  distribution: "Private",
  endpointUrl: "https://triage.acme.dev/api/reintersect",
  redirectUris: [],
  versions: [],
  domains: [],
  githubTrusts: [],
  installs: [],
};

export const STORY_ARCHIVED_APP = { ...STORY_APP, archivedAt: NOW - HOUR_MS };

export const STORY_UNINSTALLED_APP = { ...STORY_APP, installs: [] };

export const STORY_DEV_INSTALL_ONLY_APP = {
  ...STORY_APP,
  installs: STORY_APP.installs.filter(({ kind }) => kind === "DevMember"),
};

const STORY_CODE_ICON = `appIcons/${STORY_APP_ID}/code/${"a".repeat(64)}.png`;

export const STORY_UPLOADED_ICON_APP = {
  ...STORY_APP,
  iconAssetId: `appIcons/${STORY_APP_ID}/settings-icon.png`,
};

export const STORY_CODE_ICON_APP = {
  ...STORY_APP,
  iconAssetId: STORY_CODE_ICON,
  iconSetInCode: true,
  versions: STORY_VERSIONS.map((entry) =>
    entry.status === "Published"
      ? { ...entry, manifest: { ...entry.manifest, icon: STORY_CODE_ICON } }
      : entry,
  ),
};

export const STORY_UNREADABLE_APP = {
  ...STORY_APP,
  versions: [{ ...STORY_VERSIONS[1], manifest: { schemaVersion: 2, blocks: "soon" } }],
};

export const STORY_APP_LIST = [
  { ...BASE_APP },
  {
    ...BASE_APP,
    id: "app-self-hosted",
    slug: "linear-triage",
    name: "Linear Triage",
    description: null,
    hosting: "SelfHosted",
    distribution: "Private",
  },
  {
    ...BASE_APP,
    id: "app-standup",
    slug: "standup-digest",
    name: "Standup Digest",
    description:
      "Posts a morning summary of yesterday's decisions and open action items to each circle.",
  },
];

export const STORY_ENV_VARS: ReadonlyArray<AppEnvVar> = [
  {
    environment: "production",
    key: "VERCEL_TOKEN",
    secret: true,
    value: null,
    updatedAt: new Date(NOW - 3 * DAY_MS),
  },
  {
    environment: "production",
    key: "REGION",
    secret: false,
    value: "eu-west-1",
    updatedAt: new Date(NOW - 6 * DAY_MS),
  },
  {
    environment: "preview",
    key: "VERCEL_TOKEN",
    secret: true,
    value: null,
    updatedAt: new Date(NOW - 2 * DAY_MS),
  },
  {
    environment: "preview",
    key: "SLACK_WEBHOOK_URL",
    secret: true,
    value: null,
    updatedAt: new Date(NOW - 2 * DAY_MS),
  },
];

const delivery = (index: number, fields: Partial<AppDeliveriesPage["deliveries"][number]>) => ({
  id: `delivery-${index}`,
  class: "lifecycle" as const,
  type: "decision.published",
  status: "delivered" as const,
  attempts: 1,
  failure: null,
  responseStatus: 200,
  latencyMs: 184,
  installId: "install-workspace",
  versionId: "version-3",
  createdAt: new Date(NOW - index * 7 * MINUTE_MS),
  deliveredAt: new Date(NOW - index * 7 * MINUTE_MS + 200),
  nextAttemptAt: null,
  ...fields,
});

export const STORY_DELIVERIES: AppDeliveriesPage = {
  deliveries: [
    delivery(1, {
      class: "interactive",
      type: "block.action",
      status: "failed",
      failure: "timeout",
      responseStatus: null,
      latencyMs: 5000,
      deliveredAt: null,
    }),
    delivery(2, {
      status: "pending",
      attempts: 3,
      failure: "http_status",
      responseStatus: 502,
      latencyMs: 410,
      deliveredAt: null,
      nextAttemptAt: new Date(NOW + 4 * MINUTE_MS),
    }),
    delivery(3, {
      type: "app.installed",
      status: "dead",
      attempts: 20,
      failure: "unreachable",
      responseStatus: null,
      latencyMs: null,
      deliveredAt: null,
    }),
    delivery(4, { class: "interactive", type: "block.render", latencyMs: 96 }),
    delivery(5, { type: "reference.created", versionId: "version-2" }),
  ],
  nextCursor: "delivery-5",
  pausedInstalls: 0,
};

export const STORY_PAUSED_DELIVERIES: AppDeliveriesPage = {
  ...STORY_DELIVERIES,
  pausedInstalls: 1,
};

export const STORY_EMPTY_DELIVERIES: AppDeliveriesPage = {
  deliveries: [],
  nextCursor: null,
  pausedInstalls: 0,
};

const logEntry = (index: number, fields: Partial<AppRuntimeLogEntry>): AppRuntimeLogEntry => ({
  deliveryId: `delivery-${index}`,
  appId: STORY_APP_ID,
  installId: "install-workspace",
  versionId: "version-3",
  scriptName: "app_app-story_v3",
  outcome: "ok",
  eventTimestamp: NOW - index * 9 * MINUTE_MS,
  cpuTime: 6,
  wallTime: 182,
  truncated: false,
  logs: [
    {
      level: "log",
      timestamp: NOW - index * 9 * MINUTE_MS + 2,
      message: "Rendering go-no-go for deploy dpl_8Kq2",
    },
    {
      level: "info",
      timestamp: NOW - index * 9 * MINUTE_MS + 40,
      message: "Vercel checks: 4 passed, 0 failed",
    },
  ],
  exceptions: [],
  droppedLogs: 0,
  receivedAt: NOW - index * 9 * MINUTE_MS + 600,
  ...fields,
});

export const STORY_LOGS: ReadonlyArray<AppRuntimeLogEntry> = [
  logEntry(1, {
    outcome: "exception",
    wallTime: 1240,
    logs: [
      { level: "log", timestamp: NOW - 9 * MINUTE_MS, message: "Promoting dpl_8Kq2 to production" },
      {
        level: "error",
        timestamp: NOW - 9 * MINUTE_MS + 900,
        message: "Vercel answered 403: token lacks deployments:write",
      },
    ],
    exceptions: [
      {
        name: "VercelError",
        message: "Forbidden: the token can't promote deployments in team acme",
        timestamp: NOW - 9 * MINUTE_MS + 1100,
      },
    ],
  }),
  logEntry(2, {}),
  logEntry(3, { truncated: true, droppedLogs: 14, versionId: "version-2" }),
  logEntry(4, { logs: [], deliveryId: null, installId: null }),
];

export const STORY_SOURCE_REPOSITORY_ID = "repository-source";
const TARGET_ID = "repository-target";

const hostedRepository = (fields: Record<string, unknown>) => ({
  id: STORY_SOURCE_REPOSITORY_ID,
  organizationId: STORY_ORG_ID,
  createdByMemberId: OWNER_ID,
  kind: "AppSource",
  provider: "CodeStorage",
  name: "release-gate",
  codeStorageName: `production/${STORY_ORG_ID}/${STORY_SOURCE_REPOSITORY_ID}`,
  githubOwner: null,
  githubName: null,
  githubRepositoryId: null,
  defaultBranch: "main",
  headSha: "9f1c2e7a8b3d4c5e",
  lastPushedAt: NOW - 3 * HOUR_MS,
  status: "Active",
  moveStartedAt: null,
  movedAt: null,
  retiredAt: null,
  movedToId: null,
  createdAt: NOW - 6 * DAY_MS,
  updatedAt: NOW - 3 * HOUR_MS,
  movedTo: undefined,
  ...fields,
});

const githubRepository = (fields: Record<string, unknown>) =>
  hostedRepository({
    id: TARGET_ID,
    provider: "GitHub",
    codeStorageName: null,
    githubOwner: "acme",
    githubName: "release-gate",
    githubRepositoryId: "4242",
    headSha: null,
    lastPushedAt: null,
    status: "Moving",
    moveStartedAt: NOW - 2 * MINUTE_MS,
    ...fields,
  });

export const STORY_STORED_SOURCE_APP = { ...STORY_APP, sourceRepository: hostedRepository({}) };

export const STORY_UNSAVED_SOURCE_APP = {
  ...STORY_APP,
  sourceRepository: hostedRepository({ headSha: null, lastPushedAt: null }),
};

export const STORY_GITHUB_SOURCE_APP = {
  ...STORY_APP,
  sourceRepository: githubRepository({
    status: "Active",
    headSha: "9f1c2e7a8b3d4c5e",
    lastPushedAt: NOW - 3 * HOUR_MS,
    moveStartedAt: null,
  }),
};

export const STORY_MOVING_SOURCE_APP = {
  ...STORY_APP,
  sourceRepository: hostedRepository({ movedToId: TARGET_ID, movedTo: githubRepository({}) }),
};

export const STORY_MOVE_FAILED_SOURCE_APP = {
  ...STORY_APP,
  sourceRepository: hostedRepository({
    movedToId: TARGET_ID,
    movedTo: githubRepository({
      status: "Retired",
      moveStartedAt: null,
      retiredAt: NOW - 8 * MINUTE_MS,
    }),
  }),
};

export const STORY_ARCHIVED_SOURCE_APP = { ...STORY_STORED_SOURCE_APP, archivedAt: NOW - HOUR_MS };

export const STORY_GITHUB_TARGET_READY = {
  status: "ready",
  accountLogin: "acme",
  suggestedName: "release-gate",
} as const;

const INSTALL_URL = "https://github.com/apps/reintersect-repositories/installations/new";

export const STORY_GITHUB_TARGET_UNAVAILABLE = {
  notConfigured: { status: "unavailable", reason: "not-configured", url: null },
  notConnected: { status: "unavailable", reason: "not-connected", url: null },
  notOrganization: { status: "unavailable", reason: "not-organization", url: null },
  appNotInstalled: { status: "unavailable", reason: "app-not-installed", url: INSTALL_URL },
  suspended: { status: "unavailable", reason: "suspended", url: INSTALL_URL },
  missingPermission: { status: "unavailable", reason: "missing-permission", url: INSTALL_URL },
  selectedRepositories: {
    status: "unavailable",
    reason: "selected-repositories",
    url: INSTALL_URL,
  },
  unreachable: { status: "unavailable", reason: "unavailable", url: null },
} as const;
