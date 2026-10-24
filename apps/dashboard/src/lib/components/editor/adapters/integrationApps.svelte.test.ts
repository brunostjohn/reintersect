import { Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { zeroIntegrationInstalledApps } from "./integrationApps.svelte";

const zero = vi.hoisted(() => ({
  enabled: true,
  rows: {} as Record<string, ReadonlyArray<unknown>>,
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    appInstalls: { workspace: () => "workspace", mine: () => "mine" },
    mcpConnectors: { workspace: () => "connectors" },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => string | undefined) => ({
    get current() {
      const name = query();

      return name === undefined ? undefined : zero.rows[name];
    },
  }),
}));

vi.mock("$lib/components/apps/useIntegrationsFlag.svelte", () => ({
  useIntegrationsFlag: () => ({
    get enabled() {
      return zero.enabled;
    },
  }),
}));

const MANIFEST = {
  schemaVersion: 1,
  name: "Deploys",
  slug: "deploys",
  hosting: "self",
  endpoint: { url: "https://deploys.example.com/reintersect" },
  scopes: [],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [{ id: "file-ticket", label: "File a ticket" }],
  events: [],
};

const APP = {
  id: "app-deploys",
  slug: "deploys",
  name: "Deploys",
  system: false,
  iconAssetId: null,
};

const install = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  kind: "Workspace",
  status: "Active",
  versionId: `${id}-version`,
  app: APP,
  version: { manifest: MANIFEST },
  ...overrides,
});

beforeEach(() => {
  zero.enabled = true;
  zero.rows = {
    workspace: [
      install("install-active"),
      install("install-review", { status: "AwaitingReconsent" }),
      install("install-suspended", { status: "Suspended" }),
      install("install-archived", { app: { ...APP, archivedAt: 1 } }),
      install("install-orphan", { app: null }),
      install("install-broken", { version: { manifest: { blocks: [] } } }),
    ],
    mine: [install("install-dev", { kind: "DevMember" })],
    connectors: [
      { id: "connector-linear", slug: "linear", name: "Linear", app: null },
      { id: "connector-deploys", slug: "deploys-mcp", name: "Deploys MCP", app: APP },
    ],
  };
});

describe("zeroIntegrationInstalledApps", () => {
  it("keeps only usable installs, with the member's dev installs first", () => {
    const installed = zeroIntegrationInstalledApps();

    expect(installed.apps.map(({ installId, dev }) => ({ installId, dev }))).toEqual([
      { installId: "install-dev", dev: true },
      { installId: "install-active", dev: false },
      { installId: "install-review", dev: false },
      { installId: "install-broken", dev: false },
    ]);
  });

  it("decodes each manifest with the canonical schema and keeps unreadable ones apart", () => {
    const installed = zeroIntegrationInstalledApps();
    const manifests = installed.apps.map(({ manifest }) => Option.isSome(manifest));

    expect(manifests).toEqual([true, true, true, false]);
  });

  it("answers the agent, editor and palette lookups from one source", () => {
    const installed = zeroIntegrationInstalledApps();

    expect(installed.namesFor("deploys")).toEqual({ appName: "Deploys", connectorName: undefined });
    expect(installed.namesFor("linear")).toEqual({ appName: undefined, connectorName: "Linear" });
    expect(installed.connectorNameOf("connector-deploys")).toBe("Deploys MCP");
    expect(
      Option.map(installed.connectorById("connector-deploys"), ({ app }) => app?.name),
    ).toEqual(Option.some("Deploys"));
    expect(installed.attributionOf("app-deploys")).toEqual({
      name: "Deploys",
      iconUrl: undefined,
      system: false,
    });
    expect(installed.attributionOf("app-missing")).toBeUndefined();
    expect(Option.isSome(installed.byInstallId("install-review"))).toBe(true);
    expect(Option.isNone(installed.byInstallId("install-suspended"))).toBe(true);
  });

  it("carries the app's system flag into the attribution", () => {
    zero.rows = {
      ...zero.rows,
      mine: [],
      workspace: [install("install-system", { app: { ...APP, id: "app-system", system: true } })],
    };

    const installed = zeroIntegrationInstalledApps();

    expect(installed.attributionOf("app-system")?.system).toBe(true);
  });

  it("attributes a rendered icon with its transformed ladder", () => {
    zero.rows = {
      ...zero.rows,
      mine: [],
      workspace: [
        install("install-active", {
          app: { ...APP, iconAssetId: "appIcons/app-deploys/icon.png", iconTransformedAt: 1 },
        }),
      ],
    };

    const installed = zeroIntegrationInstalledApps();

    expect(installed.attributionOf("app-deploys")?.iconSrcset).toContain(
      "appIcons/app-deploys/icon.png__v/w64.webp 64w",
    );
  });

  it("offers the commands of installs that declare any", () => {
    const deploy = { name: "deploy", description: "Deploy a service", options: [] };

    zero.rows = {
      ...zero.rows,
      mine: [
        install("install-dev", { version: { manifest: { ...MANIFEST, commands: [deploy] } } }),
      ],
    };

    const installed = zeroIntegrationInstalledApps();

    expect(
      installed.commandApps.map(({ installId, commands }) => ({ installId, commands })),
    ).toEqual([{ installId: "install-dev", commands: [deploy] }]);
  });

  it("keeps an offline dev install out of the offered lists but still resolves it", () => {
    const installed = zeroIntegrationInstalledApps();

    expect(installed.invocableApps.map(({ installId }) => installId)).toEqual([
      "install-active",
      "install-review",
      "install-broken",
    ]);
    expect(Option.isSome(installed.byInstallId("install-dev"))).toBe(true);
  });

  it("offers a dev install's commands while its dev session is live", () => {
    const deploy = { name: "deploy", description: "Deploy a service", options: [] };

    zero.rows = {
      ...zero.rows,
      mine: [
        install("install-dev", {
          kind: "DevMember",
          devSessionConnectedAt: 1,
          version: { manifest: { ...MANIFEST, commands: [deploy] } },
        }),
      ],
    };

    const installed = zeroIntegrationInstalledApps();

    expect(installed.invocableApps.map(({ installId }) => installId)).toEqual([
      "install-dev",
      "install-active",
      "install-review",
      "install-broken",
    ]);
    expect(installed.commandApps.map(({ installId }) => installId)).toEqual(["install-dev"]);
  });

  it("offers a dev install whose hosted preview has a bundle without a dev session", () => {
    zero.rows = {
      ...zero.rows,
      mine: [
        install("install-hosted-preview", {
          kind: "DevMember",
          app: { ...APP, hosting: "Hosted" },
          version: { manifest: MANIFEST, status: "Preview", bundleSha: "sha-bundle" },
        }),
        install("install-hosted-unbundled", {
          kind: "DevMember",
          app: { ...APP, id: "app-unbundled", hosting: "Hosted" },
          version: { manifest: MANIFEST, status: "Preview", bundleSha: null },
        }),
      ],
    };

    const installed = zeroIntegrationInstalledApps();

    expect(installed.invocableApps.map(({ installId }) => installId)).toEqual([
      "install-hosted-preview",
      "install-active",
      "install-review",
      "install-broken",
    ]);
  });

  it("knows no apps while the integrations flag is off", () => {
    zero.enabled = false;

    const installed = zeroIntegrationInstalledApps();

    expect(installed.apps).toEqual([]);
    expect(installed.connectors).toEqual([]);
  });
});
