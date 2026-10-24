import type { IntegrationCommandApp } from "@reintersect/tiptap-svelte";
import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
import type {
  InstalledIntegrationApp,
  IntegrationAppIdentity,
  IntegrationInstalledAppsSource,
  IntegrationInstalledConnector,
} from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";
import { appIconSources } from "$lib/components/apps/appIcon";
import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { integrationManifestOf } from "./integrationManifest";

const USABLE_INSTALL_STATUSES: ReadonlyArray<string> = ["Active", "AwaitingReconsent"];

interface AppRow {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly system: boolean;
  readonly iconAssetId?: string | null;
  readonly iconTransformedAt?: number | null;
  readonly archivedAt?: number | null;
  readonly hosting?: string;
}

interface InstallVersionRow {
  readonly manifest: unknown;
  readonly status?: string;
  readonly bundleSha?: string | null;
}

interface InstallRow {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly versionId: string;
  readonly devSessionConnectedAt?: number | null;
  readonly app?: AppRow | null;
  readonly version?: InstallVersionRow | null;
}

interface ConnectorRow {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly app?: AppRow | null;
}

const appIdentityOf = (app: AppRow): IntegrationAppIdentity => ({
  appId: app.id,
  slug: app.slug,
  name: app.name,
  system: app.system,
  iconAssetId: app.iconAssetId ?? null,
  iconTransformedAt: app.iconTransformedAt ?? null,
  ...appIconSources(app),
});

const routesToDevServer = (row: InstallRow, app: AppRow) =>
  row.kind === "DevMember" &&
  (app.hosting !== "Hosted" ||
    (row.version?.status === "Preview" && row.version.bundleSha == null));

const installedApp = (row: InstallRow) => {
  const dev = row.kind === "DevMember";

  return Option.flatMap(Option.fromNullable(row.app), (app) =>
    Option.liftPredicate(
      {
        ...appIdentityOf(app),
        installId: row.id,
        dev,
        invocable: !routesToDevServer(row, app) || row.devSessionConnectedAt != null,
        versionId: row.versionId,
        manifest: integrationManifestOf(row.version?.manifest),
      } satisfies InstalledIntegrationApp,
      () => app.archivedAt == null && Array.contains(USABLE_INSTALL_STATUSES, row.status),
    ),
  );
};

const commandAppOf = ({
  appId,
  installId,
  slug,
  name,
  iconUrl,
  iconSrcset,
  dev,
  manifest,
}: InstalledIntegrationApp) =>
  Option.flatMap(manifest, ({ commands }) =>
    Option.liftPredicate(
      {
        appId,
        installId,
        slug,
        name,
        iconUrl,
        iconSrcset,
        dev,
        commands,
      } satisfies IntegrationCommandApp,
      () => commands.length > 0,
    ),
  );

const installedConnector = (row: ConnectorRow): IntegrationInstalledConnector => ({
  connectorId: row.id,
  slug: row.slug,
  name: row.name,
  app: Option.getOrNull(Option.map(Option.fromNullable(row.app), appIdentityOf)),
});

export class IntegrationInstalledApps {
  readonly #source: () => IntegrationInstalledAppsSource;

  constructor(source: () => IntegrationInstalledAppsSource) {
    this.#source = source;
  }

  get apps() {
    return this.#source().apps;
  }

  get connectors() {
    return this.#source().connectors;
  }

  get invocableApps() {
    return Array.filter(this.apps, ({ invocable }) => invocable !== false);
  }

  get commandApps() {
    return Array.filterMap(this.invocableApps, commandAppOf);
  }

  byAppId = (appId: string | undefined) => Array.findFirst(this.apps, (app) => app.appId === appId);

  bySlug = (slug: string) => Array.findFirst(this.apps, (app) => app.slug === slug);

  byInstallId = (installId: string) =>
    Array.findFirst(this.apps, (app) => app.installId === installId);

  connectorById = (connectorId: string | undefined) =>
    Array.findFirst(this.connectors, (connector) => connector.connectorId === connectorId);

  connectorBySlug = (slug: string) =>
    Array.findFirst(this.connectors, (connector) => connector.slug === slug);

  connectorNameOf = (connectorId: string) =>
    Option.getOrUndefined(Option.map(this.connectorById(connectorId), ({ name }) => name));

  namesFor = (slug: string) => ({
    appName: Option.getOrUndefined(Option.map(this.bySlug(slug), ({ name }) => name)),
    connectorName: Option.getOrUndefined(
      Option.map(this.connectorBySlug(slug), ({ name }) => name),
    ),
  });

  attributionOf = (appId: string | undefined): BlockUiAttribution | undefined =>
    Option.getOrUndefined(
      Option.map(this.byAppId(appId), ({ name, iconUrl, iconSrcset, system }) => ({
        name,
        iconUrl,
        iconSrcset,
        system,
      })),
    );
}

export const zeroIntegrationInstalledApps = () => {
  const flag = useIntegrationsFlag();
  const workspace = useZeroQuery(() =>
    flag.enabled ? queries.appInstalls.workspace({}) : undefined,
  );
  const dev = useZeroQuery(() => (flag.enabled ? queries.appInstalls.mine({}) : undefined));
  const connectors = useZeroQuery(() =>
    flag.enabled ? queries.mcpConnectors.workspace({}) : undefined,
  );

  const apps = $derived(
    Array.filterMap([...(dev.current ?? []), ...(workspace.current ?? [])], installedApp),
  );
  const installedConnectors = $derived(Array.map(connectors.current ?? [], installedConnector));

  return new IntegrationInstalledApps(() => ({ apps, connectors: installedConnectors }));
};

const INSTALLED_APPS_KEY: unique symbol = Symbol.for("@reintersect/dashboard/integration-apps");

export const provideIntegrationInstalledApps = (apps: IntegrationInstalledApps) =>
  setContext(INSTALLED_APPS_KEY, apps);

export const useIntegrationInstalledApps = () =>
  getContext<IntegrationInstalledApps | undefined>(INSTALLED_APPS_KEY);
