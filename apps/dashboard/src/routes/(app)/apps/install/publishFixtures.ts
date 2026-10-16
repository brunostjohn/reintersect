// i18n-ignore-file: story and test fixture data standing in for an agent-built app and its request
import type { AppPublishRequest } from "./publishTypes";
import { NO_ACCESS } from "./consentFixtures";

const OFFSITE_ACCESS = {
  ...NO_ACCESS,
  scopes: ["blocks:write" as const],
  blocks: [{ type: "offsite-poll", title: "Offsite poll", insertable: true }],
  actions: [
    {
      blockType: "offsite-poll",
      name: "close",
      title: "Close",
      description: "Close the poll and keep the results.",
      readOnly: false,
      destructive: false,
      agent: true,
    },
  ],
};

export const OFFSITE_FIRST_PUBLISH: AppPublishRequest = {
  requestId: "request_offsite",
  status: "pending",
  createdAt: new Date("2026-10-05T09:30:00Z"),
  app: {
    id: "app_offsite",
    slug: "offsite-poll-a1b2c3",
    name: "Offsite poll",
    description: "Pick the team offsite city with a live poll.",
    iconAssetId: null,
    hosting: "reintersect",
    distribution: "private",
    publisherName: "Acme",
    sameWorkspace: true,
  },
  version: {
    id: "version_offsite_2",
    number: 2,
    playgroundUrl: "https://app.reintersect.com/dev/app_offsite?version=version_offsite_2",
  },
  published: null,
  requester: { memberId: "member_ines", name: "Ines Okafor" },
  decision: null,
  access: OFFSITE_ACCESS,
  added: OFFSITE_ACCESS,
  removed: NO_ACCESS,
  installConfig: {
    type: "object",
    properties: {
      team: { type: "string", title: "Team", description: "Who the poll is for." },
    },
    required: ["team"],
  },
  configuredKeys: [],
  missingEnv: [],
  workspaceInstall: "none",
  canDecide: true,
};

export const OFFSITE_UPDATE: AppPublishRequest = {
  ...OFFSITE_FIRST_PUBLISH,
  requestId: "request_offsite_update",
  version: {
    id: "version_offsite_4",
    number: 4,
    playgroundUrl: "https://app.reintersect.com/dev/app_offsite?version=version_offsite_4",
  },
  published: { id: "version_offsite_3", number: 3 },
  access: {
    ...OFFSITE_ACCESS,
    scopes: ["blocks:write", "notifications:write"],
    egressHosts: ["api.linear.app"],
  },
  added: { ...NO_ACCESS, scopes: ["notifications:write"], egressHosts: ["api.linear.app"] },
  removed: { ...NO_ACCESS, blocks: [{ type: "legacy-tally", title: "Tally", insertable: true }] },
  installConfig: null,
  configuredKeys: ["team"],
  workspaceInstall: "active",
};

export const OFFSITE_MISSING_ENV: AppPublishRequest = {
  ...OFFSITE_UPDATE,
  missingEnv: ["LINEAR_API_KEY"],
};

export const OFFSITE_DECIDED_AT = new Date("2026-10-05T11:00:00Z");
