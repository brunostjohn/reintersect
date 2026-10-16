import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Schema } from "effect";
import {
  appAccessCategories,
  appAccessDigest,
  appAccessGrants,
  storedAppAccessGrants,
  widenedAppAccess,
} from "#services/apps/registry/accessDigest";
import { appManifestHash } from "#services/apps/registry/manifestHash";

const manifest = {
  scopes: ["replies:write", "blocks:write"],
  egressHosts: ["api.example.com"],
  domains: ["example.com"],
  events: ["block.created"],
  blocks: [
    {
      type: "deploy",
      actions: [
        { name: "refresh", hints: { readOnly: true, destructive: false } },
        { name: "promote", hints: { readOnly: false, destructive: false } },
        { name: "abort", hints: { readOnly: false, destructive: true } },
      ],
    },
  ],
  messageActions: [{ id: "summarize" }],
};

describe("appAccessGrants", () => {
  it("lists every access-bearing declaration once, sorted, and skips read-only actions", () => {
    expect(appAccessGrants(manifest)).toStrictEqual([
      "action:deploy/abort",
      "action:deploy/promote",
      "destructive:deploy/abort",
      "domain:example.com",
      "egress:api.example.com",
      "event:block.created",
      "message-action:summarize",
      "scope:blocks:write",
      "scope:replies:write",
    ]);
  });

  it("produces the same digest regardless of declaration order", () => {
    const reordered = {
      ...manifest,
      scopes: ["blocks:write", "replies:write"],
      mcp: undefined,
    };

    expect(appAccessDigest(appAccessGrants(reordered))).toBe(
      appAccessDigest(appAccessGrants(manifest)),
    );
  });

  it("decodes stored manifests and treats an unreadable one as granting nothing", () => {
    expect(storedAppAccessGrants({ ...manifest, name: "Extra fields are ignored" })).toStrictEqual(
      appAccessGrants(manifest),
    );
    expect(storedAppAccessGrants({ scopes: "replies:write" })).toStrictEqual([]);
  });
});

describe("presentation-only manifest edits", () => {
  const presented = {
    staleAfter: 300,
    anonymous: true,
    description: "Promote the build to production.",
  };

  const wire = (presentation: Partial<typeof presented>) =>
    Schema.decodeUnknownSync(ReintersectAppManifestSchema)({
      schemaVersion: 1,
      name: "Deploys",
      slug: "deploys",
      hosting: "reintersect",
      scopes: manifest.scopes,
      egressHosts: manifest.egressHosts,
      domains: manifest.domains,
      env: [],
      blocks: [
        {
          type: "deploy",
          title: "Deploy",
          insertable: true,
          reopenable: false,
          staleAfter: presentation.staleAfter,
          props: { type: "object" },
          state: { type: "object" },
          inputs: {
            vote: { kind: "choice", values: ["go", "nogo"], anonymous: presentation.anonymous },
          },
          sections: [],
          actions: [
            {
              name: "promote",
              description: presentation.description,
              hints: { readOnly: false, destructive: true, idempotent: false },
              scopes: ["blocks:write"],
              agent: true,
            },
          ],
        },
      ],
      references: [],
      messageActions: [],
      events: manifest.events,
    });

  it("keeps the access digest when descriptions, staleAfter or anonymous inputs change", () => {
    const digestOf = (presentation: Partial<typeof presented>) =>
      appAccessDigest(appAccessGrants(wire(presentation)));

    expect(wire(presented).blocks[0]?.actions[0]?.description).toBe(presented.description);
    expect(digestOf({ description: presented.description })).toBe(digestOf({}));
    expect(digestOf(presented)).toBe(digestOf({}));
  });
});

describe("widenedAppAccess", () => {
  it("widens when a message action asks for more context and narrows back without reconsent", () => {
    const withContext = (context?: "message" | "thread" | "conversation") =>
      appAccessGrants({ ...manifest, messageActions: [{ id: "summarize", context }] });

    expect(withContext("message")).toStrictEqual(appAccessGrants(manifest));
    expect(widenedAppAccess(withContext(), withContext("conversation"))).toStrictEqual([
      "message-action:summarize#conversation",
      "message-action:summarize#thread",
    ]);
    expect(widenedAppAccess(withContext("conversation"), withContext("thread"))).toStrictEqual([]);
    expect(appAccessCategories(withContext("thread"))).toContain("message_actions");
  });

  it("reports nothing when access stays the same or narrows", () => {
    const granted = appAccessGrants(manifest);
    const narrowed = appAccessGrants({ ...manifest, scopes: ["blocks:write"], events: [] });

    expect(widenedAppAccess(granted, granted)).toStrictEqual([]);
    expect(widenedAppAccess(granted, narrowed)).toStrictEqual([]);
  });

  it("reports new scopes, hosts, MCP servers and actions that lost their read-only hint", () => {
    const granted = appAccessGrants(manifest);
    const widened = appAccessGrants({
      ...manifest,
      scopes: [...manifest.scopes, "notifications:write"],
      egressHosts: [...manifest.egressHosts, "*.example.org"],
      mcp: { url: "https://example.com/mcp" },
      blocks: [
        {
          type: "deploy",
          actions: [{ name: "refresh", hints: { readOnly: false, destructive: false } }],
        },
      ],
    });
    const added = widenedAppAccess(granted, widened);

    expect(added).toStrictEqual([
      "action:deploy/refresh",
      "egress:*.example.org",
      "mcp:https://example.com/mcp",
      "scope:notifications:write",
    ]);
    expect(appAccessCategories(added)).toStrictEqual(["actions", "egress_hosts", "mcp", "scopes"]);
  });
});

describe("appManifestHash", () => {
  it("ignores object key order but not array order", () => {
    expect(appManifestHash({ a: 1, b: { c: [1, 2], d: "x" } })).toBe(
      appManifestHash({ b: { d: "x", c: [1, 2] }, a: 1 }),
    );
    expect(appManifestHash({ a: [1, 2] })).not.toBe(appManifestHash({ a: [2, 1] }));
  });
});
