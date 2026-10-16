import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
import type { ConnectorResourceRow } from "#svelte/nodes/externalReference/connectorRow.ts";
import type { ReferenceDataAdapter } from "#svelte/nodes/externalReference/types.ts";
import type {
  IntegrationAppAdapter,
  IntegrationGrantedDetails,
  IntegrationWithheldAccess,
} from "./types";
import { snapshotOfReferenceDetails } from "@reintersect/effect/schema";
import {
  integrationRef,
  integrationReferenceIdentifier,
} from "@reintersect/effect/schema/externalReferences";
import { STORY_APP_ICON_URL } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const APP_ID = "cm8x2k1v40000acmedeploys1";

const MINUTE = 60_000;

const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

const identityOf = (kind: string, externalId: string, url: string) => ({
  provider: "integration" as const,
  appId: APP_ID,
  kind,
  externalId,
  identifier: integrationReferenceIdentifier({ appId: APP_ID, kind, externalId }),
  url,
});

export const INTEGRATION_STORY_APP: BlockUiAttribution = {
  name: "Acme Deploys",
  iconUrl: STORY_APP_ICON_URL,
  href: "/settings/workspace/integrations",
};

export const INTEGRATION_STORY_DEPLOYMENT: IntegrationGrantedDetails = {
  ...identityOf("deployment", "dpl_9xk2", "https://deploys.example.com/acme/web/dpl_9xk2"),
  access: "granted",
  title: "web v2.4.0 to production",
  description:
    "Promoted after a clean canary on iad1. Error rate held at 0.2% for the full window.",
  summary: "Promoted after a clean canary on iad1. Error rate held at 0.2% for the full window.",
  subtitle: "acme/web on main, by Ada Lovelace",
  icon: "rocket",
  status: { state: "success", label: "Ready" },
  updatedAt: isoAgo(4 * MINUTE),
};

export const INTEGRATION_STORY_RUNBOOK: IntegrationGrantedDetails = {
  ...identityOf("runbook", "rb_rollback", "https://deploys.example.com/acme/runbooks/rollback"),
  access: "granted",
  title: "Rolling back a bad deploy",
  description:
    "How to put web back on the last good deploy, purge the cache and post on the status page.",
  summary:
    "How to put web back on the last good deploy, purge the cache and post on the status page.",
  subtitle: "Platform runbooks",
  updatedAt: isoAgo(3 * 24 * 60 * MINUTE),
};

const LONG_SUMMARY =
  "Invoices exported from the EU cluster between 09:00 and 11:30 came out empty after a configuration change restarted the export worker. Finance needs a fresh export for every affected account before month end, and support is holding replies until then.";

export const INTEGRATION_STORY_LONG: IntegrationGrantedDetails = {
  ...identityOf("support-ticket", "T-48213", "https://help.example.com/acme/tickets/48213"),
  access: "granted",
  title:
    "Customers on the EU cluster could not export invoices between 09:00 and 11:30 because the export worker kept restarting after a configuration change",
  description: LONG_SUMMARY,
  summary: LONG_SUMMARY,
  subtitle: "Billing, payments and invoicing queue, escalated by the on-call rotation for finance",
  icon: "ticket",
  status: { state: "warning", label: "Waiting on customer" },
  updatedAt: isoAgo(26 * MINUTE),
};

export const integrationStoryRunning = (externalId: string): IntegrationGrantedDetails => ({
  ...identityOf("deployment", externalId, `https://deploys.example.com/acme/api/${externalId}`),
  access: "granted",
  title: "api v1.18.2 to staging",
  description: "Building from main. Tests are halfway through.",
  summary: "Building from main. Tests are halfway through.",
  status: { state: "running", label: "Building" },
  updatedAt: isoAgo(MINUTE),
});

export const integrationStoryFailed = (externalId: string): IntegrationGrantedDetails => ({
  ...identityOf("deployment", externalId, `https://deploys.example.com/acme/worker/${externalId}`),
  access: "granted",
  title: "worker v3.0.0 to production",
  description: "The health check failed twice, so the deploy rolled back.",
  summary: "The health check failed twice, so the deploy rolled back.",
  status: { state: "failure", label: "Failed" },
  updatedAt: isoAgo(12 * MINUTE),
});

export const integrationStoryWithheld = (
  access: IntegrationWithheldAccess,
): IntegrationReferenceDetails => ({
  ...identityOf(
    "deployment",
    `dpl_${access}`,
    `https://deploys.example.com/acme/web/dpl_${access}`,
  ),
  access,
  title: "deploys.example.com",
  description: null,
});

export const integrationAttrsOf = (
  details: IntegrationReferenceDetails,
  title: string | null = null,
): ExternalReferenceAttrs => ({
  provider: "integration",
  identifier: details.identifier,
  url: details.url,
  title,
});

export const integrationRecordOf = (details: IntegrationReferenceDetails): ConnectorResourceRow => {
  const snapshot = snapshotOfReferenceDetails(details);

  return {
    provider: "Integration",
    externalRef: integrationRef(details.identifier),
    url: snapshot.url,
    title: snapshot.title,
    description: snapshot.description,
    state: snapshot.state,
    authorLogin: snapshot.authorLogin,
    authorName: snapshot.authorName,
    authorAvatarUrl: snapshot.authorAvatarUrl,
    externalCreatedAt: snapshot.externalCreatedAt?.getTime() ?? null,
    externalUpdatedAt: snapshot.externalUpdatedAt?.getTime() ?? null,
    details: snapshot.details,
    syncedAt: Date.now(),
    goneAt: null,
  };
};

const storyQuery = <T>(read: () => T | undefined, settled: boolean): ReactiveQuery<T> => ({
  get current() {
    return read();
  },
  get status() {
    if (!settled) return read() === undefined ? "loading" : "incomplete";

    return read() === undefined ? "notFound" : "complete";
  },
  stale: false,
  error: undefined,
  details: { source: "static" },
});

interface IntegrationStoryDataOptions {
  readonly scope: string;
  readonly rows: ReadonlyArray<ConnectorResourceRow>;
  readonly settled: boolean;
}

export const integrationStoryData = ({
  scope,
  rows,
  settled,
}: IntegrationStoryDataOptions): ReferenceDataAdapter => ({
  scope,
  useConnectorResource: (args) =>
    storyQuery(() => {
      const lookup = args();

      return lookup && rows.find((row) => row.externalRef === lookup.externalRef);
    }, settled),
});

export const integrationStoryApps = (app: BlockUiAttribution): IntegrationAppAdapter => ({
  useApp: (args) => storyQuery(() => (args() === undefined ? undefined : app), true),
});
