import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
import { installedAppAccessOf } from "./installedAppAccess";

const MANIFEST = {
  schemaVersion: 1,
  name: "Hubble",
  slug: "hubble",
  hosting: "reintersect",
  scopes: ["conversations:read", "blocks:write"],
  egressHosts: ["api.hubble.dev"],
  domains: ["hubble.dev"],
  env: [],
  blocks: [
    {
      type: "deploy",
      title: "Deploy",
      insertable: true,
      reopenable: false,
      props: {},
      state: {},
      inputs: {},
      sections: [],
      actions: [
        {
          name: "promote",
          description: "Promote the build to production.",
          hints: { readOnly: false, destructive: false, idempotent: false },
          scopes: [],
          agent: true,
        },
        {
          name: "rollback",
          hints: { readOnly: false, destructive: true, idempotent: false },
          scopes: [],
          agent: false,
        },
        {
          name: "status.check",
          hints: { readOnly: true, destructive: false, idempotent: true },
          scopes: [],
          agent: true,
        },
      ],
    },
  ],
  references: [
    {
      kind: "build",
      title: "Build",
      patterns: [{ id: "build", pattern: "https://hubble.dev/builds/:id" }],
      searchable: true,
      hasBlock: false,
    },
  ],
  messageActions: [
    { id: "summarize", label: "Summarize", context: "thread" },
    { id: "file-ticket", label: "File a ticket" },
  ],
  events: ["decision.published"],
  mcp: { url: "https://hubble.dev/mcp", auth: "oauth" },
};

const EMPTY_MANIFEST = {
  ...MANIFEST,
  scopes: [],
  egressHosts: [],
  domains: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
  mcp: undefined,
};

describe("installedAppAccessOf", () => {
  it("reads granted scopes and what the installed version adds", () => {
    const access = Option.getOrThrow(
      installedAppAccessOf({
        scopes: ["conversations:read", "blocks:write", "unknown:scope"],
        manifest: MANIFEST,
      }),
    );

    expect(access.scopes).toStrictEqual(["conversations:read", "blocks:write"]);
    expect(access.events).toStrictEqual(["decision.published"]);
    expect(access.egressHosts).toStrictEqual(["api.hubble.dev"]);
    expect(access.mcpUrl).toBe("https://hubble.dev/mcp");
    expect(access.domains).toStrictEqual([{ domain: "hubble.dev" }]);
    expect(access.references).toStrictEqual([{ kind: "build", title: "Build" }]);
    expect(access.blocks).toStrictEqual([{ type: "deploy", title: "Deploy", insertable: true }]);
    expect(access.actions).toStrictEqual([
      {
        blockType: "deploy",
        name: "promote",
        title: "Promote",
        description: "Promote the build to production.",
        readOnly: false,
        destructive: false,
        agent: true,
      },
      {
        blockType: "deploy",
        name: "rollback",
        title: "Rollback",
        description: null,
        readOnly: false,
        destructive: true,
        agent: false,
      },
      {
        blockType: "deploy",
        name: "status.check",
        title: "Status check",
        description: null,
        readOnly: true,
        destructive: false,
        agent: true,
      },
    ]);
    expect(access.messageActions).toStrictEqual([
      { id: "summarize", label: "Summarize", context: "thread" },
      { id: "file-ticket", label: "File a ticket", context: "message" },
    ]);
    expect(isAppAccessEmpty(access)).toBe(false);
  });

  it("refuses a manifest that doesn't match the canonical schema instead of reading it as empty", () => {
    expect(
      installedAppAccessOf({ scopes: ["decisions:read"], manifest: { nope: true } }),
    ).toStrictEqual(Option.none());
    expect(
      installedAppAccessOf({
        scopes: [],
        manifest: { ...MANIFEST, events: ["decision.published", "future.event"] },
      }),
    ).toStrictEqual(Option.none());
    expect(installedAppAccessOf({ scopes: [], manifest: null })).toStrictEqual(Option.none());
  });

  it("reports an app with no access at all", () => {
    const access = Option.getOrThrow(
      installedAppAccessOf({ scopes: [], manifest: EMPTY_MANIFEST }),
    );

    expect(isAppAccessEmpty(access)).toBe(true);
  });
});
