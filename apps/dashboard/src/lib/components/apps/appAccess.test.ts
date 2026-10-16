import type { AppAccessAction, AppAccessListing } from "./types";
import { describe, expect, it } from "vitest";
import {
  agentToolGroupsOf,
  blockActionGroupsOf,
  blockTitleOf,
  isAppAccessEmpty,
  showsActionName,
} from "./appAccess";

const actionOf = (action: Partial<AppAccessAction> & Pick<AppAccessAction, "name">) => ({
  blockType: "deploy",
  title: action.name,
  description: null,
  readOnly: false,
  destructive: false,
  agent: false,
  ...action,
});

const BLOCKS = [
  { type: "deploy", title: "Deploy", insertable: true },
  { type: "gate", title: "Release gate", insertable: false },
  { type: "previews", title: "Previews", insertable: true },
];

const ACTIONS = [
  actionOf({ blockType: "gate", name: "approve", title: "Approve", agent: true }),
  actionOf({ name: "promote", title: "Promote", agent: true }),
  actionOf({ name: "rollback", title: "Rollback", destructive: true }),
  actionOf({ blockType: "gate", name: "skip", title: "Skip" }),
];

const EMPTY: AppAccessListing = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
};

describe("isAppAccessEmpty", () => {
  it("treats any single grant or contribution as access", () => {
    expect(isAppAccessEmpty(EMPTY)).toBe(true);
    expect(isAppAccessEmpty({ ...EMPTY, mcpUrl: "https://hubble.dev/mcp" })).toBe(false);
    expect(isAppAccessEmpty({ ...EMPTY, domains: [{ domain: "hubble.dev" }] })).toBe(false);
    expect(
      isAppAccessEmpty({ ...EMPTY, messageActions: [{ id: "a", label: "A", context: "message" }] }),
    ).toBe(false);
  });
});

describe("blockTitleOf", () => {
  it("falls back to the block type when the catalog doesn't know it", () => {
    expect(blockTitleOf(BLOCKS, "gate")).toBe("Release gate");
    expect(blockTitleOf(BLOCKS, "retired")).toBe("retired");
  });
});

describe("showsActionName", () => {
  it("shows the code name only when it says more than the title", () => {
    expect(showsActionName(actionOf({ name: "promote", title: "Promote" }))).toBe(false);
    expect(showsActionName(actionOf({ name: "logs.view", title: "Logs view" }))).toBe(true);
  });
});

describe("blockActionGroupsOf", () => {
  it("groups actions under their block in catalog order", () => {
    expect(
      blockActionGroupsOf(BLOCKS, ACTIONS).map(({ title, actions }) => ({
        title,
        names: actions.map(({ name }) => name),
      })),
    ).toStrictEqual([
      { title: "Deploy", names: ["promote", "rollback"] },
      { title: "Release gate", names: ["approve", "skip"] },
    ]);
  });
});

describe("agentToolGroupsOf", () => {
  it("lists block preparation for insertable blocks and only the actions agents can run", () => {
    expect(
      agentToolGroupsOf({ catalog: BLOCKS, blocks: BLOCKS, actions: ACTIONS }).map(
        ({ title, insertable, actions }) => ({
          title,
          insertable,
          names: actions.map(({ name }) => name),
        }),
      ),
    ).toStrictEqual([
      { title: "Deploy", insertable: true, names: ["promote"] },
      { title: "Release gate", insertable: false, names: ["approve"] },
      { title: "Previews", insertable: true, names: [] },
    ]);
  });

  it("names blocks from the catalog when only new actions are listed", () => {
    expect(
      agentToolGroupsOf({ catalog: BLOCKS, blocks: [], actions: ACTIONS }).map(
        ({ title }) => title,
      ),
    ).toStrictEqual(["Deploy", "Release gate"]);
  });
});
