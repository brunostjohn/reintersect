// i18n-ignore-file: story and test fixture data standing in for app manifests and workspaces
import type { AppConsentAccess } from "$lib/components/apps/types";
import type {
  AppInstallConsentRequest,
  AppInstallRequest,
  AppReconsentRequest,
  ConfigIssue,
  ConsentWorkspace,
} from "./types";

export const ACME: ConsentWorkspace = {
  id: "org_acme",
  name: "Acme",
  logo: null,
  imageTransformedAt: null,
};

export const GLOBEX: ConsentWorkspace = {
  id: "org_globex",
  name: "Globex",
  logo: null,
  imageTransformedAt: null,
};

export const WORKSPACES = [ACME, GLOBEX];

export const NO_ACCESS: AppConsentAccess = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
};

export const LAUNCHPAD_ACCESS: AppConsentAccess = {
  scopes: ["conversations:read", "replies:write", "blocks:write", "notifications:write"],
  events: ["app.installed", "decision.published", "app.mentioned"],
  egressHosts: ["api.vercel.com", "*.vercel.app"],
  domains: [
    { domain: "launchpad.dev", verified: true },
    { domain: "preview.launchpad.dev", verified: false },
  ],
  mcpUrl: "https://launchpad.dev/mcp",
  blocks: [
    { type: "deploy", title: "Deploy status", insertable: true },
    { type: "preview-list", title: "Previews", insertable: true },
  ],
  actions: [
    {
      blockType: "deploy",
      name: "logs.view",
      title: "Logs view",
      description: "Show the build and runtime logs for this deploy.",
      readOnly: true,
      destructive: false,
      agent: true,
    },
    {
      blockType: "deploy",
      name: "redeploy",
      title: "Redeploy",
      description: null,
      readOnly: false,
      destructive: false,
      agent: true,
    },
    {
      blockType: "preview-list",
      name: "preview.delete",
      title: "Preview delete",
      description: "Delete the preview deployment and free its URL.",
      readOnly: false,
      destructive: true,
      agent: false,
    },
  ],
  references: [{ kind: "deployment", title: "Deployment" }],
  messageActions: [
    { id: "deploy-branch", label: "Deploy this branch", context: "thread" },
    { id: "release-notes", label: "Draft release notes", context: "conversation" },
  ],
};

export const LAUNCHPAD_CONFIG: AppInstallRequest["installConfig"] = {
  type: "object",
  properties: {
    team: {
      type: "string",
      title: "Vercel team",
      description: "The team slug that owns your projects.",
    },
    environment: {
      type: "string",
      title: "Default environment",
      enum: ["preview", "production"],
      default: "preview",
    },
    maxPreviews: {
      type: "integer",
      title: "Preview limit",
      description: "How many previews to keep for each conversation.",
      default: 5,
    },
    notifyOnFailure: { type: "boolean", title: "Post when a deploy fails", default: true },
    webhookSecret: { type: "string", title: "Webhook secret", writeOnly: true },
  },
  required: ["team", "webhookSecret"],
};

export const MIXED_CONFIG: AppInstallRequest["installConfig"] = {
  type: "object",
  properties: {
    region: {
      title: "Region",
      anyOf: [
        { const: "eu", title: "Europe" },
        { const: "us", title: "United States" },
      ],
    },
    projects: {
      type: "array",
      title: "Projects",
      description: "Set from the app's own settings page.",
      items: { type: "string" },
    },
    sampleRate: { type: "number", title: "Sample rate" },
  },
  required: ["region", "projects"],
};

export const REF_CONFIG: AppInstallRequest["installConfig"] = {
  $defs: {
    Team: {
      type: "string",
      title: "Vercel team",
      description: "The team slug that owns your projects.",
    },
    DeployToken: { type: "string", title: "Deploy token", writeOnly: true },
    Region: {
      anyOf: [
        { const: "iad1", title: "Washington, D.C." },
        { const: "fra1", title: "Frankfurt" },
        { type: "null" },
      ],
    },
  },
  type: "object",
  properties: {
    team: { $ref: "#/$defs/Team" },
    deployToken: { $ref: "#/$defs/DeployToken" },
    region: { $ref: "#/$defs/Region", title: "Build region" },
  },
  required: ["team", "deployToken"],
};

export const LAUNCHPAD_REQUEST: AppInstallRequest = {
  kind: "workspace",
  app: {
    id: "app_launchpad",
    slug: "launchpad",
    name: "Launchpad",
    description:
      "Deploy previews from a conversation and keep their status next to the discussion.",
    iconAssetId: null,
    hosting: "self",
    distribution: "link",
    publisherName: "Northwind Labs",
    sameWorkspace: false,
  },
  version: { id: "version_7", number: 7, accessDigest: "digest_7" },
  access: LAUNCHPAD_ACCESS,
  installConfig: LAUNCHPAD_CONFIG,
  configuredKeys: [],
  existing: null,
  canApprove: true,
  devInstallAvailable: false,
  redirectOrigin: "https://launchpad.dev",
};

export const LAUNCHPAD_DIRECT_REQUEST: AppInstallConsentRequest = {
  kind: "workspace",
  app: {
    ...LAUNCHPAD_REQUEST.app,
    distribution: "private",
    publisherName: ACME.name,
    sameWorkspace: true,
  },
  version: LAUNCHPAD_REQUEST.version,
  access: LAUNCHPAD_ACCESS,
  installConfig: LAUNCHPAD_CONFIG,
  configuredKeys: [],
  existing: null,
  canApprove: true,
  devInstallAvailable: true,
};

export const CONFIG_ISSUES: ReadonlyArray<ConfigIssue> = [
  { key: "team", problem: "missing" },
  { key: "maxPreviews", problem: "type" },
  { key: "", problem: "too-large" },
];

export const LAUNCHPAD_RECONSENT: AppReconsentRequest = {
  installId: "install_launchpad",
  app: LAUNCHPAD_REQUEST.app,
  currentVersion: { id: "version_7", number: 7 },
  version: { id: "version_8", number: 8, accessDigest: "digest_8" },
  access: {
    ...LAUNCHPAD_ACCESS,
    scopes: [...LAUNCHPAD_ACCESS.scopes, "decisions:write"],
    egressHosts: [...LAUNCHPAD_ACCESS.egressHosts, "api.github.com"],
  },
  added: {
    ...NO_ACCESS,
    scopes: ["decisions:write"],
    egressHosts: ["api.github.com"],
    actions: [
      {
        blockType: "deploy",
        name: "rollback",
        title: "Rollback",
        description: "Roll production back to the previous deploy.",
        readOnly: false,
        destructive: true,
        agent: true,
      },
    ],
  },
  installConfig: {
    ...LAUNCHPAD_CONFIG,
    properties: {
      ...LAUNCHPAD_CONFIG?.properties,
      githubOrg: {
        type: "string",
        title: "GitHub organisation",
        description: "Where Launchpad opens rollback pull requests.",
      },
    },
    required: ["team", "webhookSecret", "githubOrg"],
  },
  configuredKeys: ["team", "environment", "maxPreviews", "notifyOnFailure", "webhookSecret"],
  canApprove: true,
};
