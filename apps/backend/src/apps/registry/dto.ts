import type {
  AppDistribution,
  AppEnvironment,
  AppHosting,
} from "@reintersect/database/generatedClient";
import { appDomainChallenge } from "@reintersect/effect/services";

export const APP_ROW_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  hosting: true,
  distribution: true,
  endpointUrl: true,
  clientId: true,
  redirectUris: true,
  ownerMemberId: true,
  organizationId: true,
  createdAt: true,
  archivedAt: true,
} as const;

export const APP_DOMAIN_SELECT = {
  id: true,
  domain: true,
  token: true,
  verifiedAt: true,
  lastCheckedAt: true,
} as const;

export const APP_GITHUB_TRUST_SELECT = {
  id: true,
  repository: true,
  repositoryId: true,
  ref: true,
  environment: true,
  createdAt: true,
} as const;

export const HOSTING_TO_WIRE = {
  SelfHosted: "self",
  Hosted: "reintersect",
} as const satisfies Record<AppHosting, string>;

export const HOSTING_FROM_WIRE = {
  self: "SelfHosted",
  reintersect: "Hosted",
} as const satisfies Record<string, AppHosting>;

export const DISTRIBUTION_TO_WIRE = { Private: "private", Link: "link" } as const satisfies Record<
  AppDistribution,
  string
>;

export const DISTRIBUTION_FROM_WIRE = {
  private: "Private",
  link: "Link",
} as const satisfies Record<string, AppDistribution>;

export const ENVIRONMENT_TO_WIRE = {
  Preview: "preview",
  Production: "production",
} as const satisfies Record<AppEnvironment, string>;

export const ENVIRONMENT_FROM_WIRE = {
  preview: "Preview",
  production: "Production",
} as const satisfies Record<string, AppEnvironment>;

interface AppRow {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly hosting: AppHosting;
  readonly distribution: AppDistribution;
  readonly endpointUrl: string | null;
  readonly clientId: string;
  readonly redirectUris: ReadonlyArray<string>;
  readonly ownerMemberId: string | null;
  readonly createdAt: Date;
  readonly archivedAt: Date | null;
}

interface AppDomainRow {
  readonly id: string;
  readonly domain: string;
  readonly token: string;
  readonly verifiedAt: Date | null;
  readonly lastCheckedAt: Date | null;
}

export const toAppSummary = (app: AppRow) => ({
  id: app.id,
  slug: app.slug,
  name: app.name,
  description: app.description,
  hosting: HOSTING_TO_WIRE[app.hosting],
  distribution: DISTRIBUTION_TO_WIRE[app.distribution],
  endpointUrl: app.endpointUrl,
  clientId: app.clientId,
  redirectUris: app.redirectUris,
  ownerMemberId: app.ownerMemberId,
  createdAt: app.createdAt,
  archivedAt: app.archivedAt,
});

export const toAppDomain = (row: AppDomainRow) => ({
  id: row.id,
  domain: row.domain,
  verifiedAt: row.verifiedAt,
  lastCheckedAt: row.lastCheckedAt,
  challenge: appDomainChallenge({ domain: row.domain, token: row.token }),
});
