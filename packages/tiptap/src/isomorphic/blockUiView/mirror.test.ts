import { describe, expect, it } from "vitest";
import { integrationBlockMirrorRow } from "./mirror.ts";

const MIRROR = {
  id: "mirror_copy",
  revision: 3,
  final: true,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: "web v2.4.0 shipped." }, content: [] },
  summary: "web v2.4.0 shipped.",
  appName: "Acme Deploys",
  appSystem: false,
  originWorkspaceName: "Rocicorp",
};

describe("integrationBlockMirrorRow", () => {
  it("reads another workspace's snapshot as a read-only row named with that workspace", () => {
    expect(integrationBlockMirrorRow(MIRROR, "https://cdn.example.com/acme.png")).toStrictEqual({
      id: "mirror_copy",
      revision: 3,
      final: true,
      tree: MIRROR.tree,
      summary: "web v2.4.0 shipped.",
      reopenable: false,
      canReopen: false,
      audienceSlots: [],
      staleAfter: null,
      readOnly: true,
      attribution: {
        name: "Acme Deploys",
        system: false,
        workspace: "Rocicorp",
        iconUrl: "https://cdn.example.com/acme.png",
      },
    });
  });

  it("leaves the icon out when the app has none", () => {
    expect(integrationBlockMirrorRow(MIRROR, undefined).attribution).toStrictEqual({
      name: "Acme Deploys",
      system: false,
      workspace: "Rocicorp",
    });
  });

  it("flags a snapshot of a block Reintersect's agent made so the frame drops its attribution", () => {
    expect(
      integrationBlockMirrorRow({ ...MIRROR, appName: "Reintersect", appSystem: true }, undefined)
        .attribution,
    ).toStrictEqual({ name: "Reintersect", system: true, workspace: "Rocicorp" });
  });
});
