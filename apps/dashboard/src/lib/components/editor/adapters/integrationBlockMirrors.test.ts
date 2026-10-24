import type { IntegrationBlockMirrorResult } from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import { integrationBlockMirrorRow } from "./integrationBlockMirrors";

const MIRROR = {
  id: "mirror_copy",
  originBlockId: "block_origin",
  peerId: "peer_guest",
  organizationId: "org_guest",
  teamId: "team_guest",
  postId: "post_copy",
  commentId: null,
  appId: "app_acme",
  appName: "Acme Deploys",
  appIconKey: "apps/acme.png",
  appSystem: false,
  originWorkspaceName: "Rocicorp",
  blockType: "deploy",
  title: "Deploy web",
  summary: "web v2.4.0 shipped.",
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: "web v2.4.0 shipped." }, content: [] },
  revision: 3,
  final: true,
  createdAt: 0,
  updatedAt: 0,
} satisfies NonNullable<IntegrationBlockMirrorResult>;

describe("integrationBlockMirrorRow", () => {
  it("reads another workspace's snapshot as a read-only row named with that workspace", () => {
    expect(integrationBlockMirrorRow(MIRROR)).toMatchObject({
      id: "mirror_copy",
      revision: 3,
      final: true,
      summary: "web v2.4.0 shipped.",
      reopenable: false,
      canReopen: false,
      audienceSlots: [],
      staleAfter: null,
      readOnly: true,
      attribution: {
        name: "Acme Deploys",
        workspace: "Rocicorp",
        iconUrl: expect.stringContaining("apps/acme.png"),
      },
    });
  });

  it("leaves the icon out when the app has none", () => {
    expect(integrationBlockMirrorRow({ ...MIRROR, appIconKey: null }).attribution).toStrictEqual({
      name: "Acme Deploys",
      system: false,
      workspace: "Rocicorp",
    });
  });
});
