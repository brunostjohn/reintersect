/// <reference types="jest" />

import type {
  IntegrationBlockMirrorResult,
  IntegrationBlockResult,
  IntegrationBlockTalliesResult,
  IntegrationBlockViewerValuesResult,
} from "@reintersect/zero";
import { mirrorBlockRow, originBlockRow, talliesOf, viewerValuesOf, voterIdsOf } from "./rows";

jest.mock("@/lib/apolloCdn", () => ({
  wrapApollo: (key?: string | null) => (key ? `https://cdn.test/${key}` : undefined),
}));

const origin = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "block_1",
    revision: 2,
    final: false,
    tree: { type: "uiBlock" },
    summary: "Ship it?",
    reopenable: true,
    createdByMemberId: "member_creator",
    teamId: "circle_1",
    staleAfter: 1_700_000_000_000,
    audienceSlots: [{ id: "slot_row", slot: "slot_0", tree: { type: "uiBlock" }, kind: "Creator" }],
    install: { kind: "Workspace", memberId: null },
    ...overrides,
  }) as unknown as NonNullable<IntegrationBlockResult>;

const viewer = { memberId: "member_viewer", workspaceAdmin: false, circles: [] };

describe("originBlockRow", () => {
  it("maps the synced row onto the block view", () => {
    expect(originBlockRow(origin(), viewer)).toEqual({
      id: "block_1",
      revision: 2,
      final: false,
      tree: { type: "uiBlock" },
      summary: "Ship it?",
      reopenable: true,
      canReopen: false,
      audienceSlots: [{ slot: "slot_0", tree: { type: "uiBlock" } }],
      staleAfter: 1_700_000_000_000,
      developerMemberId: undefined,
    });
    expect(originBlockRow(origin({ staleAfter: undefined }), viewer).staleAfter).toBeNull();
  });

  it("lets the creator, workspace admins and circle admins reopen", () => {
    expect(originBlockRow(origin(), { ...viewer, memberId: "member_creator" }).canReopen).toBe(
      true,
    );
    expect(originBlockRow(origin(), { ...viewer, workspaceAdmin: true }).canReopen).toBe(true);
    expect(
      originBlockRow(origin(), {
        ...viewer,
        circles: [{ teamId: "circle_1", role: "admin" }],
      }).canReopen,
    ).toBe(true);
    expect(
      originBlockRow(origin(), {
        ...viewer,
        circles: [
          { teamId: "circle_1", role: "member" },
          { teamId: "circle_2", role: "owner" },
        ],
      }).canReopen,
    ).toBe(false);
  });

  it("names the developer only for a developer's test install", () => {
    expect(
      originBlockRow(origin({ install: { kind: "DevMember", memberId: "member_dev" } }), viewer)
        .developerMemberId,
    ).toBe("member_dev");
    expect(
      originBlockRow(origin({ install: { kind: "Workspace", memberId: "member_dev" } }), viewer)
        .developerMemberId,
    ).toBeUndefined();
  });

  it("keeps the app's name and freezes the block once the app is uninstalled or retired", () => {
    const app = { name: "Smoke Poll", iconAssetId: "icons/smoke.png", archivedAt: null };

    expect(
      originBlockRow(
        origin({ install: { kind: "Workspace", memberId: null, status: "Revoked" }, app }),
        viewer,
      ),
    ).toMatchObject({
      attribution: { name: "Smoke Poll", iconUrl: "https://cdn.test/icons/smoke.png" },
      readOnly: true,
      inactive: "uninstalled",
    });
    expect(
      originBlockRow(
        origin({
          install: { kind: "Workspace", memberId: null, status: "Active" },
          app: { ...app, archivedAt: 1_700_000_000_000 },
        }),
        viewer,
      ).inactive,
    ).toBe("retired");
    expect(
      originBlockRow(
        origin({ install: { kind: "Workspace", memberId: null, status: "Active" }, app }),
        viewer,
      ),
    ).not.toHaveProperty("readOnly");
  });
});

describe("originBlockRow icon", () => {
  it("carries the app icon's render stamp into the attribution", () => {
    const app = {
      name: "Smoke Poll",
      iconAssetId: "icons/smoke.png",
      iconTransformedAt: 1_700_000_000_000,
      archivedAt: null,
    };

    expect(originBlockRow(origin({ app }), viewer).attribution).toMatchObject({
      iconUrl: "https://cdn.test/icons/smoke.png",
      iconTransformedAt: 1_700_000_000_000,
    });
  });
});

describe("mirrorBlockRow", () => {
  const mirror = {
    id: "mirror_1",
    revision: 4,
    final: true,
    tree: { type: "uiBlock" },
    summary: "Deploy approved",
    appName: "Acme Deploys",
    appIconKey: "icons/acme.png",
    appSystem: false,
    originWorkspaceName: "Acme",
  } as unknown as NonNullable<IntegrationBlockMirrorResult>;

  it("reads mirrors as read-only with the origin workspace in the attribution", () => {
    expect(mirrorBlockRow(mirror)).toMatchObject({
      id: "mirror_1",
      readOnly: true,
      reopenable: false,
      canReopen: false,
      audienceSlots: [],
      staleAfter: null,
      attribution: {
        name: "Acme Deploys",
        system: false,
        workspace: "Acme",
        iconUrl: "https://cdn.test/icons/acme.png",
      },
    });
  });

  it("flags a snapshot of a block Reintersect's agent made so the frame drops its attribution", () => {
    expect(
      mirrorBlockRow({ ...mirror, appName: "Reintersect", appIconKey: null, appSystem: true })
        .attribution,
    ).toStrictEqual({ name: "Reintersect", system: true, workspace: "Acme" });
  });
});

describe("originBlockRow system app", () => {
  it("flags blocks the agent made through the hidden system app", () => {
    const app = { name: "Reintersect", system: true, iconAssetId: null, archivedAt: null };

    expect(
      originBlockRow(
        origin({ install: { kind: "Workspace", memberId: null, status: "Active" }, app }),
        viewer,
      ).attribution,
    ).toEqual({ name: "Reintersect", system: true });
  });
});

describe("viewerValuesOf", () => {
  it("decodes stored values and drops shapes it does not know", () => {
    const rows = [
      { input: "i:venue", value: "lisbon" },
      { input: "i:days", value: ["mon", "tue"] },
      { input: "i:notify", value: true },
      { input: "i:broken", value: { nested: 1 } },
    ] as unknown as IntegrationBlockViewerValuesResult;

    expect(viewerValuesOf(rows)).toEqual([
      { input: "i:venue", value: "lisbon" },
      { input: "i:days", value: ["mon", "tue"] },
      { input: "i:notify", value: true },
      { input: "i:broken", value: null },
    ]);
  });
});

describe("talliesOf", () => {
  const rows = [
    { input: "i:venue", value: "lisbon", count: 2, voters: ["member_a", "member_b"] },
    { input: "i:venue", value: "dublin", count: 1, voters: ["member_a"] },
    { input: "i:venue", value: "berlin", count: 3, voters: "not a list" },
  ] as unknown as IntegrationBlockTalliesResult;

  it("collects each voter once", () => {
    expect(voterIdsOf(rows)).toEqual(["member_a", "member_b"]);
  });

  it("names the voters it can resolve and keeps the rest anonymous", () => {
    const members = [
      { id: "member_a", user: { firstName: "Ada", lastName: "Lovelace", image: "avatars/ada" } },
    ];

    expect(talliesOf(rows, members)).toEqual([
      {
        input: "i:venue",
        value: "lisbon",
        count: 2,
        voters: [
          {
            memberId: "member_a",
            name: "Ada Lovelace",
            imageUrl: "https://cdn.test/avatars/ada",
          },
          { memberId: "member_b", name: undefined, imageUrl: undefined },
        ],
      },
      {
        input: "i:venue",
        value: "dublin",
        count: 1,
        voters: [
          {
            memberId: "member_a",
            name: "Ada Lovelace",
            imageUrl: "https://cdn.test/avatars/ada",
          },
        ],
      },
      { input: "i:venue", value: "berlin", count: 3, voters: [] },
    ]);
  });
});
