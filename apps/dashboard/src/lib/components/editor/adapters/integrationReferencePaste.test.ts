import type { IntegrationReferencePasteAdapter } from "@reintersect/tiptap-svelte";
import type { InstalledIntegrationApp } from "./types";
import { Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { provideIntegrationReferencePaste } from "./integrationReferencePaste";

const rpc = vi.hoisted(() => ({
  answers: [] as ReadonlyArray<unknown>,
  failure: undefined as unknown,
  payloads: [] as Array<unknown>,
}));

const pasteAdapter = vi.hoisted(() => ({
  current: undefined as IntegrationReferencePasteAdapter | undefined,
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  setIntegrationReferencePasteAdapter: (adapter: IntegrationReferencePasteAdapter) => {
    pasteAdapter.current = adapter;
  },
}));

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

      return rpc.failure === undefined ? Effect.succeed(rpc.answers) : Effect.fail(rpc.failure);
    },
  };

  return {
    AppReferencesRPCClient,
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
  description: "Ready in production",
  access: "granted",
  summary: "Ready in production",
};

const installedApp = (references: number) =>
  ({
    installId: "install_1",
    appId: "app_deploys",
    slug: "deploys",
    name: "Deploys",
    iconAssetId: null,
    dev: false,
    versionId: "version_1",
    manifest: Option.some({
      blocks: [],
      references: Array.from({ length: references }, (_, index) => ({
        kind: `kind-${index}`,
        title: "Deployment",
        patterns: [{ id: "deployment", pattern: "https://deploys.example.com/:team/:id" }],
        searchable: false,
        hasBlock: false,
      })),
      messageActions: [],
      commands: [],
      events: [],
    }),
  }) satisfies InstalledIntegrationApp;

const provide = (apps: ReadonlyArray<InstalledIntegrationApp>) => {
  provideIntegrationReferencePaste({ apps });

  if (!pasteAdapter.current) throw new Error("The paste adapter was not provided");

  return pasteAdapter.current;
};

beforeEach(() => {
  rpc.answers = [];
  rpc.failure = undefined;
  rpc.payloads = [];
  pasteAdapter.current = undefined;
});

describe("provideIntegrationReferencePaste", () => {
  it("asks the server only while an installed app declares a reference", () => {
    expect(provide([]).claimable).toBe(false);
    expect(provide([installedApp(0)]).claimable).toBe(false);
    expect(provide([installedApp(0), installedApp(1)]).claimable).toBe(true);
  });

  it("checks a link pasted into a circle with that circle so Connect circles get none", async () => {
    rpc.answers = [{ _tag: "Resolved", url: DEPLOY_URL, details: DETAILS }];

    const placement = await provide([installedApp(1)]).claim({
      url: DEPLOY_URL,
      target: { kind: "circle", circleId: "circle_1", conversationId: "post_1" },
    });

    expect(rpc.payloads).toStrictEqual([
      { urls: [DEPLOY_URL], source: "paste", circleId: "circle_1" },
    ]);
    expect(placement).toStrictEqual({ identifier: DETAILS.identifier, url: DEPLOY_URL });
  });

  it("checks links pasted outside a circle without a circle", async () => {
    await provide([installedApp(1)]).claim({
      url: DEPLOY_URL,
      target: { kind: "message", memberId: "member_2" },
    });
    await provide([installedApp(1)]).claim({ url: DEPLOY_URL, target: undefined });

    expect(rpc.payloads).toStrictEqual([
      { urls: [DEPLOY_URL], source: "paste" },
      { urls: [DEPLOY_URL], source: "paste" },
    ]);
  });

  it.each([
    {
      _tag: "Withheld",
      url: DEPLOY_URL,
      appId: "app_deploys",
      kind: "deployment",
      access: "forbidden",
    },
    { _tag: "Failed", url: DEPLOY_URL, appId: "app_deploys", kind: "deployment" },
    { _tag: "Unmatched", url: DEPLOY_URL },
  ])("offers no app reference for a $_tag answer", async (answer) => {
    rpc.answers = [answer];

    await expect(
      provide([installedApp(1)]).claim({ url: DEPLOY_URL, target: undefined }),
    ).resolves.toBeUndefined();
  });

  it("offers no app reference when the server can't be reached", async () => {
    rpc.failure = { _tag: "DbError", message: "down" };

    await expect(
      provide([installedApp(1)]).claim({ url: DEPLOY_URL, target: undefined }),
    ).resolves.toBeUndefined();
  });
});
