import { Record } from "effect";
import { describe, expect, it } from "vitest";
import {
  viewerBlockAssetUrl,
  viewerBlockRow,
  viewerBlockTallies,
  viewerIntegrationApp,
} from "./viewerBlockData";
import {
  APP_ICON_URL,
  BLOCK_APP,
  CANARY_ASSET_ID,
  CHECKLIST_BLOCK_ID,
  DEPLOY_BLOCK_ID,
  DEPLOY_SUMMARY,
  integrationBlockResources,
  UNSHARED_BLOCK_ID,
} from "./viewerBlockFixtures";

const BACKEND_URL = "https://api.test/";

const CANARY_PATH = `/connect/asset/conn_1/key_1/${CANARY_ASSET_ID}`;

const resources = integrationBlockResources(CANARY_PATH);

const agentResources = {
  ...resources,
  integrationBlocks: Record.map(resources.integrationBlocks ?? {}, (block) => ({
    ...block,
    app: { ...block.app, name: "Reintersect", system: true },
  })),
};

describe("viewerBlockRow", () => {
  it("serves a block snapshot as a row nobody can reopen or refresh", () => {
    expect(viewerBlockRow({ resources, blockId: DEPLOY_BLOCK_ID })).toMatchObject({
      id: DEPLOY_BLOCK_ID,
      revision: 4,
      final: false,
      summary: DEPLOY_SUMMARY,
      reopenable: false,
      canReopen: false,
      audienceSlots: [],
      staleAfter: null,
    });
  });

  it("keeps a closed block closed and names another workspace's snapshot with it", () => {
    expect(viewerBlockRow({ resources, blockId: CHECKLIST_BLOCK_ID })).toMatchObject({
      final: true,
      attribution: { name: "Rocicorp Deploys", iconUrl: APP_ICON_URL, workspace: "Rocicorp" },
    });
  });

  it("flags a block Reintersect's agent made so the frame drops its attribution", () => {
    expect(
      viewerBlockRow({ resources: agentResources, blockId: DEPLOY_BLOCK_ID })?.attribution,
    ).toStrictEqual({ name: "Reintersect", system: true });
  });

  it("has no row for a block the page does not carry", () => {
    expect(viewerBlockRow({ resources, blockId: UNSHARED_BLOCK_ID })).toBeUndefined();
  });
});

describe("viewerBlockTallies", () => {
  it("serves counts with no voters", () => {
    expect(viewerBlockTallies({ resources, blockId: DEPLOY_BLOCK_ID })).toStrictEqual([
      { input: "verdict", value: "go", count: 3, voters: [] },
      { input: "verdict", value: "hold", count: 1, voters: [] },
    ]);
    expect(viewerBlockTallies({ resources, blockId: UNSHARED_BLOCK_ID })).toBeUndefined();
  });
});

describe("viewerBlockAssetUrl", () => {
  it("resolves a block image against the backend the browser calls", () => {
    expect(
      viewerBlockAssetUrl({ resources, backendUrl: BACKEND_URL, assetId: CANARY_ASSET_ID }),
    ).toBe(`https://api.test${CANARY_PATH}`);
  });

  it("has no url for an asset no block on the page lists", () => {
    expect(
      viewerBlockAssetUrl({ resources, backendUrl: BACKEND_URL, assetId: "asset_private" }),
    ).toBeUndefined();
  });
});

describe("viewerIntegrationApp", () => {
  it("names the app of a block on the page", () => {
    expect(viewerIntegrationApp(resources, { appId: BLOCK_APP.id })).toStrictEqual({
      name: "Acme Deploys",
      system: false,
    });
    expect(viewerIntegrationApp(resources, { appId: "app_other" })).toBeUndefined();
    expect(viewerIntegrationApp(resources, undefined)).toBeUndefined();
  });
});
