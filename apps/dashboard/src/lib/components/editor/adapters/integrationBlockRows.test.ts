import { describe, expect, it } from "vitest";
import {
  type HostedBlockSource,
  hostedIntegrationBlocksOf,
  integrationBlockRowOf,
  sameBlockVersion,
  sameTallies,
  talliesOf,
  viewerValuesOf,
} from "./integrationBlockRows";

const SLOT = { id: "slot-1", slot: "admins", tree: { type: "uiBlock" }, updatedAt: 10 };

const TALLY = {
  input: "vote",
  value: "yes",
  count: 2,
  voters: ["member-1", "member-2"],
  updatedAt: 1,
};

const BLOCK: HostedBlockSource = {
  id: "block-1",
  revision: 2,
  final: false,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Deploy" }, content: [] },
  summary: "Deploy",
  reopenable: true,
  teamId: "team-1",
  createdByMemberId: "member-1",
  staleAfter: null,
  updatedAt: 100,
  install: { kind: "DevMember", memberId: "member-dev" },
  audienceSlots: [SLOT],
  viewerValues: [{ input: "vote", value: ["yes"], updatedAt: 1 }],
  tallies: [TALLY],
};

describe("integrationBlockRowOf", () => {
  it("reads a preloaded block exactly as the block's own query would", () => {
    expect(integrationBlockRowOf(BLOCK, true)).toEqual({
      id: "block-1",
      revision: 2,
      final: false,
      tree: BLOCK.tree,
      summary: "Deploy",
      reopenable: true,
      canReopen: true,
      audienceSlots: [{ slot: "admins", tree: SLOT.tree }],
      staleAfter: null,
      developerMemberId: "member-dev",
    });
  });

  it("keeps the tree object, so the renderer can reuse what it built for it", () => {
    expect(integrationBlockRowOf(BLOCK, false).tree).toBe(BLOCK.tree);
  });

  it("keeps the app's name on the block and freezes it once the app is uninstalled", () => {
    const uninstalled = {
      ...BLOCK,
      install: { kind: "Workspace", memberId: null, status: "Revoked" },
      app: {
        name: "Smoke Poll",
        system: false,
        iconAssetId: "https://cdn.test/smoke.png",
        archivedAt: null,
      },
    };

    expect(integrationBlockRowOf(uninstalled, true)).toMatchObject({
      attribution: { name: "Smoke Poll", system: false, iconUrl: "https://cdn.test/smoke.png" },
      readOnly: true,
      inactive: "uninstalled",
    });
    expect(
      integrationBlockRowOf(
        { ...uninstalled, install: { kind: "Workspace", memberId: null, status: "Active" } },
        true,
      ),
    ).not.toHaveProperty("inactive");
  });

  it("attributes the block with the app icon's ladder once it is rendered", () => {
    const icon = "appIcons/app-1/icon.png";
    const app = { name: "Smoke Poll", system: false, iconAssetId: icon, archivedAt: null };

    expect(
      integrationBlockRowOf({ ...BLOCK, app: { ...app, iconTransformedAt: 1 } }, true).attribution
        ?.iconSrcset,
    ).toContain(`${icon}__v/w64.webp 64w`);
    expect(
      integrationBlockRowOf({ ...BLOCK, app: { ...app, iconTransformedAt: null } }, true)
        .attribution?.iconSrcset,
    ).toBeUndefined();
  });

  it("flags blocks the agent made through the hidden system app", () => {
    const agentBlock = {
      ...BLOCK,
      install: { kind: "Workspace", memberId: null, status: "Active" },
      app: { name: "Reintersect", system: true, iconAssetId: null, archivedAt: null },
    };

    expect(integrationBlockRowOf(agentBlock, false).attribution).toEqual({
      name: "Reintersect",
      system: true,
    });
  });
});

describe("viewer values and tallies", () => {
  it("decodes the viewer's values and names the voters it knows", () => {
    expect(viewerValuesOf(BLOCK.viewerValues)).toEqual([{ input: "vote", value: ["yes"] }]);
    expect(
      talliesOf(BLOCK.tallies, [{ id: "member-1", user: { name: "Ada", image: null } }]),
    ).toEqual([
      {
        input: "vote",
        value: "yes",
        count: 2,
        voters: [
          { memberId: "member-1", name: "Ada", imageUrl: undefined },
          { memberId: "member-2", name: undefined, imageUrl: undefined },
        ],
      },
    ]);
  });
});

describe("versions", () => {
  it("treats the same revision, write and slots as the same block", () => {
    expect(sameBlockVersion(BLOCK, { ...BLOCK, tree: { type: "uiBlock" } })).toBe(true);
    expect(sameBlockVersion(BLOCK, { ...BLOCK, updatedAt: 101 })).toBe(false);
    expect(sameBlockVersion(BLOCK, { ...BLOCK, audienceSlots: [{ ...SLOT, updatedAt: 11 }] })).toBe(
      false,
    );
  });

  it("treats an uninstall as a new version, so the fresher copy wins", () => {
    expect(
      sameBlockVersion(BLOCK, {
        ...BLOCK,
        install: { kind: "DevMember", memberId: "member-dev", status: "Revoked" },
      }),
    ).toBe(false);
  });

  it("notices a new vote", () => {
    expect(sameTallies(BLOCK.tallies, BLOCK.tallies)).toBe(true);
    expect(sameTallies(BLOCK.tallies, [{ ...TALLY, count: 3, updatedAt: 2 }])).toBe(false);
  });
});

describe("hostedIntegrationBlocksOf", () => {
  it("reads nothing from a row the page loaded without blocks", () => {
    expect(hostedIntegrationBlocksOf({})).toEqual({ blocks: [], mirrors: [] });
  });
});
