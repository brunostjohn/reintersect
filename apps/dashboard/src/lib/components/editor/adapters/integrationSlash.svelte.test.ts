import type { IntegrationSlashAdapter } from "@reintersect/tiptap-svelte";
import type { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";
import type { IntegrationInsertOutcome } from "./integrationInsert";
import type { InstalledIntegrationApp } from "./types";
import { Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IntegrationInstalledApps } from "./integrationApps.svelte";
import { integrationManifestOf } from "./integrationManifest";
import { provideIntegrationSlash } from "./integrationSlash.svelte";

const rpc = vi.hoisted(() => ({ payloads: [] as Array<unknown> }));

const inserts = vi.hoisted(() => ({
  outcome: { _tag: "Failed", message: "unset" } as IntegrationInsertOutcome,
  requests: [] as Array<unknown>,
}));

const toasts = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  loading: vi.fn(),
  info: vi.fn(),
  dismiss: vi.fn(),
}));

const slashAdapter = vi.hoisted(() => ({
  current: undefined as IntegrationSlashAdapter | undefined,
}));

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  getAllContexts: () => new Map(),
}));
vi.mock("@reintersect/tiptap-svelte", () => ({
  setIntegrationSlashAdapter: (adapter: IntegrationSlashAdapter) => {
    slashAdapter.current = adapter;
  },
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "org_1" }),
}));
vi.mock("svelte-sonner", () => ({ toast: toasts }));
vi.mock("./integrationInsert", async () => {
  const { Effect } = await import("effect");

  return {
    insertIntegrationBlock: ({ request, props }: { request: unknown; props: unknown }) => {
      inserts.requests.push({ request, props });

      return Effect.succeed(inserts.outcome);
    },
  };
});
vi.mock("./integrationPropsDialog", () => ({ openIntegrationPropsDialog: () => undefined }));
vi.mock("$lib/effect", async () => {
  const { Context, Effect } = await import("effect");
  const AppReferencesRPCClient = Context.GenericTag<{
    ResolveIntegrationReferences: (
      payload: unknown,
    ) => import("effect").Effect.Effect<ReadonlyArray<unknown>, unknown>;
  }>("AppReferencesRPCClient");
  const client = {
    ResolveIntegrationReferences: (payload: unknown) => {
      rpc.payloads.push(payload);

      return Effect.succeed([{ _tag: "Resolved", url: DEPLOY_URL, details: DETAILS }]);
    },
  };

  return {
    AppReferencesRPCClient,
    eq: { queryOptions: (options: unknown) => options },
    ReintersectClientRuntime: {
      runPromise: <A, E>(effect: import("effect").Effect.Effect<A, E, unknown>) =>
        Effect.runPromise(
          Effect.provideService(
            effect as import("effect").Effect.Effect<
              A,
              E,
              import("effect").Context.Tag.Identifier<typeof AppReferencesRPCClient>
            >,
            AppReferencesRPCClient,
            client,
          ),
        ),
    },
  };
});

const DEPLOY_URL = "https://deploys.example.com/acme/dpl_1";

const DETAILS = {
  provider: "integration",
  appId: "app_deploys",
  kind: "deployment",
  externalId: "dpl_1",
  identifier: "app_deploys:deployment:dpl_1",
  url: DEPLOY_URL,
  title: "Deploy dpl_1",
  access: "granted",
};

const APP = {
  appId: "app_deploys",
  installId: "install_1",
  slug: "deploys",
  name: "Deploys",
  dev: false,
  blocks: [],
  kinds: [{ kind: "deployment", title: "Deployment", hasBlock: false }],
};

const pick = {
  app: APP,
  kind: { kind: "deployment", title: "Deployment", hasBlock: false },
  result: { url: DEPLOY_URL, title: "Deploy dpl_1" },
};

const BLOCK_DEFAULTS = {
  insertable: true,
  reopenable: false,
  state: { type: "object", additionalProperties: false },
  inputs: {},
  sections: [],
  actions: [],
};

const BLOCKS_MANIFEST = {
  schemaVersion: 1,
  name: "Deploys",
  slug: "deploys",
  hosting: "self",
  endpoint: { url: "https://deploys.example.com/reintersect" },
  scopes: ["blocks:write"],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [
    {
      ...BLOCK_DEFAULTS,
      type: "deploy-note",
      title: "Deploy note",
      props: { type: "object", properties: { note: { type: "string" } } },
    },
    {
      ...BLOCK_DEFAULTS,
      type: "go-no-go",
      title: "Go or no go",
      props: {
        type: "object",
        properties: { service: { type: "string" } },
        required: ["service"],
      },
    },
  ],
  references: [],
  messageActions: [],
  events: [],
};

const INSTALLED: InstalledIntegrationApp = {
  appId: "app_deploys",
  slug: "deploys",
  name: "Deploys",
  iconAssetId: null,
  installId: "install_1",
  dev: false,
  versionId: "version_1",
  manifest: integrationManifestOf(BLOCKS_MANIFEST),
};

const TARGET = { kind: "circle", circleId: "circle_1" } as const;

const ATTRS = {
  blockId: "block_1",
  appId: "app_deploys",
  blockType: "deploy-note",
  title: "Deploy note",
  summary: "Deploy note",
};

const provide = (apps: ReadonlyArray<InstalledIntegrationApp> = []) => {
  provideIntegrationSlash({
    apps: new IntegrationInstalledApps(() => ({ apps, connectors: [] })),
    previews: {} as IntegrationBlockPreviews,
  });

  if (!slashAdapter.current) throw new Error("The slash adapter was not provided");

  return slashAdapter.current;
};

const insertDeployNote = (adapter: IntegrationSlashAdapter) => {
  const [app] = adapter.apps;

  if (!app) throw new Error("The slash adapter offered no app");

  const block = app.blocks.find(({ type }) => type === "deploy-note");

  if (!block) throw new Error("The slash adapter offered no deploy note");

  return adapter.insertBlock({ app, block, target: TARGET });
};

beforeEach(() => {
  rpc.payloads = [];
  inserts.requests = [];
  slashAdapter.current = undefined;
  for (const mock of Object.values(toasts)) mock.mockClear();
});

describe("provideIntegrationSlash blocks", () => {
  it("tells the slash menu which blocks open the props form first", () => {
    expect(Option.isSome(INSTALLED.manifest)).toBe(true);
    expect(
      provide([INSTALLED]).apps.flatMap(({ blocks }) =>
        blocks.map(({ type, needsInput }) => ({ type, needsInput })),
      ),
    ).toStrictEqual([
      { type: "deploy-note", needsInput: false },
      { type: "go-no-go", needsInput: true },
    ]);
  });

  it("inserts a block without input and hands back its attrs without a toast", async () => {
    inserts.outcome = { _tag: "Inserted", attrs: ATTRS };

    await expect(insertDeployNote(provide([INSTALLED]))).resolves.toStrictEqual(ATTRS);
    expect(inserts.requests).toStrictEqual([
      {
        request: {
          installId: "install_1",
          blockType: "deploy-note",
          target: TARGET,
          appName: "Deploys",
        },
        props: {},
      },
    ]);
    for (const mock of Object.values(toasts)) expect(mock).not.toHaveBeenCalled();
  });

  it("reports a failed insert with an error toast and inserts nothing", async () => {
    inserts.outcome = { _tag: "Failed", message: "Couldn't add the block." };

    await expect(insertDeployNote(provide([INSTALLED]))).resolves.toBeUndefined();
    expect(toasts.error).toHaveBeenCalledWith("Couldn't add the block.");
    expect(toasts.loading).not.toHaveBeenCalled();
    expect(toasts.success).not.toHaveBeenCalled();
  });
});

describe("provideIntegrationSlash search picks", () => {
  it("checks a pick in a circle with that circle so Connect circles get no app reference", async () => {
    const placement = await provide().resolveReference({
      ...pick,
      target: { kind: "circle", circleId: "circle_1", conversationId: "post_1" },
    });

    expect(rpc.payloads).toStrictEqual([
      { urls: [DEPLOY_URL], source: "search", circleId: "circle_1" },
    ]);
    expect(placement).toStrictEqual({ identifier: DETAILS.identifier, url: DEPLOY_URL });
  });

  it("checks picks outside a circle without a circle", async () => {
    const adapter = provide();

    await adapter.resolveReference({ ...pick, target: { kind: "message", memberId: "member_2" } });
    await adapter.resolveReference({ ...pick, target: undefined });

    expect(rpc.payloads).toStrictEqual([
      { urls: [DEPLOY_URL], source: "search" },
      { urls: [DEPLOY_URL], source: "search" },
    ]);
  });
});
