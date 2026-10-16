import type { Editor } from "@tiptap/core";
import type {
  SlashMenuCommandOption,
  SlashMenuItem,
} from "#svelte/editor/suggestions/slashMenu/types.ts";
import type { IntegrationCommandApp, IntegrationCommandPick } from "./types";
import { describe, expect, it, vi } from "vitest";
import { integrationCommandItems, withExactCommandFirst } from "./commands";

const DEPLOY = {
  name: "deploy",
  description: "Deploy a service",
  options: [
    { name: "service", description: "Which service", type: "string", required: true },
    { name: "env", description: "Where", type: "choice", required: false },
  ],
} as const;

const app = (overrides: Partial<IntegrationCommandApp> = {}): IntegrationCommandApp => ({
  appId: "app-1",
  installId: "install-1",
  slug: "acme",
  name: "Acme Deploys",
  iconUrl: "https://cdn.test/acme.png",
  dev: false,
  commands: [DEPLOY, { name: "status", description: "Show status", options: [] }],
  ...overrides,
});

const item = (
  title: string,
  commandOptions?: ReadonlyArray<SlashMenuCommandOption>,
): SlashMenuItem => ({
  title,
  description: "",
  alias: [],
  icon: {} as SlashMenuItem["icon"],
  commandOptions,
  command: () => undefined,
});

describe("integrationCommandItems", () => {
  it("offers one item per command with its options and none without a host", () => {
    const items = integrationCommandItems({ apps: [app()], choose: () => undefined });

    expect(
      items.map(({ key, title, commandOptions, detail, iconUrl }) => ({
        key,
        title,
        commandOptions,
        detail,
        iconUrl,
      })),
    ).toEqual([
      {
        key: "integration-command:install-1:deploy",
        title: "/deploy",
        commandOptions: [
          { name: "service", required: true },
          { name: "env", required: false },
        ],
        detail: undefined,
        iconUrl: "https://cdn.test/acme.png",
      },
      {
        key: "integration-command:install-1:status",
        title: "/status",
        commandOptions: [],
        detail: undefined,
        iconUrl: "https://cdn.test/acme.png",
      },
    ]);
    expect(integrationCommandItems(undefined)).toEqual([]);
  });

  it("names the app on each row once several apps offer commands", () => {
    const items = integrationCommandItems({
      apps: [
        app(),
        app({ appId: "app-2", installId: "install-2", name: "Tracker", dev: true }),
        app({ appId: "app-3", installId: "install-3", name: "Quiet", commands: [] }),
      ],
      choose: () => undefined,
    });

    expect(items.map(({ title, detail }) => `${title} ${detail}`)).toEqual([
      "/deploy Acme Deploys",
      "/status Acme Deploys",
      "/deploy Tracker · dev",
      "/status Tracker · dev",
    ]);
  });

  it("removes the typed slash text and hands the pick to the host instead of inserting", () => {
    const choose = vi.fn<(pick: IntegrationCommandPick) => void>();
    const run = vi.fn();
    const chain = { focus: () => chain, deleteRange: vi.fn(() => chain), run };
    const editor = { chain: () => chain } as unknown as Editor;
    const [deploy] = integrationCommandItems({ apps: [app()], choose });

    deploy?.command({ editor, range: { from: 1, to: 5 } });

    expect(chain.deleteRange).toHaveBeenCalledWith({ from: 1, to: 5 });
    expect(run).toHaveBeenCalled();
    expect(choose).toHaveBeenCalledWith({
      app: expect.objectContaining({ installId: "install-1" }),
      command: DEPLOY,
    });
  });
});

describe("withExactCommandFirst", () => {
  it("moves a command whose name matches the query exactly to the top", () => {
    const ranked = withExactCommandFirst(
      [
        item("Heading 1"),
        item("/deployments", []),
        item("/deploy", [{ name: "env", required: true }]),
        item("/deploy"),
      ],
      " Deploy ",
    );

    expect(ranked.map(({ title }) => title)).toEqual([
      "/deploy",
      "Heading 1",
      "/deployments",
      "/deploy",
    ]);
  });
});
