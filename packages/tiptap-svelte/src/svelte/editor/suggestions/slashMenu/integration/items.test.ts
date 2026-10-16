// @vitest-environment jsdom

import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { IntegrationSlashAdapter, IntegrationSlashApp } from "./types";
import { IntegrationBlock } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import {
  INTEGRATION_BLOCK_PLACEHOLDER,
  IntegrationBlockPlaceholder,
} from "#svelte/nodes/integrationBlock/placeholder.ts";
import { integrationSearchFor, integrationSlashItems } from "./items";

const app = (overrides: Partial<IntegrationSlashApp> = {}): IntegrationSlashApp => ({
  appId: "app-1",
  installId: "install-1",
  slug: "acme",
  name: "Acme Deploys",
  dev: false,
  blocks: [{ type: "go-no-go", title: "Go or no go", needsInput: false }],
  kinds: [{ kind: "deployment", title: "Deployment", hasBlock: false }],
  ...overrides,
});

const adapterOf = (apps: ReadonlyArray<IntegrationSlashApp>): IntegrationSlashAdapter => ({
  apps,
  insertBlock: () => Promise.resolve(undefined),
  searchQueryOptions: () => ({ queryKey: ["search"] }),
  resolveReference: () => Promise.resolve(undefined),
});

const editorWith = (nodes: Record<string, unknown>) => ({ schema: { nodes } }) as unknown as Editor;

const POSTS_EDITOR = editorWith({ integrationBlock: {} });

const TARGET = { kind: "circle", circleId: "circle-1" } as const;

describe("integrationSlashItems", () => {
  it("offers each insertable block type and one search item per app", () => {
    const items = integrationSlashItems({
      adapter: adapterOf([app(), app({ installId: "install-dev", dev: true, kinds: [] })]),
      editor: POSTS_EDITOR,
      target: TARGET,
    });

    expect(items.map(({ key }) => key)).toEqual([
      "integration:install-1:go-no-go",
      "integration:install-dev:go-no-go",
      "integration-search:app-1",
    ]);
  });

  it("drops block items without a known target and everything without an adapter", () => {
    const adapter = adapterOf([app()]);

    expect(
      integrationSlashItems({ adapter, editor: POSTS_EDITOR, target: undefined }).map(
        ({ key }) => key,
      ),
    ).toEqual(["integration-search:app-1"]);
    expect(
      integrationSlashItems({ adapter: undefined, editor: POSTS_EDITOR, target: TARGET }),
    ).toEqual([]);
  });

  it("offers only reference search in an editor without blocks that names a target", () => {
    const adapter = adapterOf([app()]);

    expect(
      integrationSlashItems({ adapter, editor: editorWith({}), target: TARGET }).map(
        ({ key }) => key,
      ),
    ).toEqual(["integration-search:app-1"]);
    expect(integrationSlashItems({ adapter, editor: editorWith({}), target: undefined })).toEqual(
      [],
    );
  });
});

describe("integrationSearchFor", () => {
  it("routes /<slug> queries to the app's search", () => {
    const adapter = adapterOf([app()]);

    expect(integrationSearchFor(adapter, "acme")?.query).toBe("");
    expect(integrationSearchFor(adapter, "acme web 42")?.query).toBe("web 42");
    expect(integrationSearchFor(adapter, "acmes")).toBeUndefined();
  });

  it("ignores apps without searchable kinds", () => {
    expect(integrationSearchFor(adapterOf([app({ kinds: [] })]), "acme")).toBeUndefined();
  });
});

const COMMAND = "/acme";

const editors: Array<Editor> = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const chooseBlock = (needsInput: boolean) => {
  const answer = Promise.withResolvers<IntegrationBlockAttrs | undefined>();
  const adapter: IntegrationSlashAdapter = {
    ...adapterOf([app({ blocks: [{ type: "go-no-go", title: "Go or no go", needsInput }] })]),
    insertBlock: () => answer.promise,
  };
  const editor = new Editor({
    extensions: [StarterKit, IntegrationBlock().baseNodeCreate(), IntegrationBlockPlaceholder],
    content: `<p>${COMMAND}</p>`,
  });
  const [item] = integrationSlashItems({ adapter, editor, target: TARGET });

  editors.push(editor);
  item?.command({ editor, range: { from: 1, to: 1 + COMMAND.length } });

  return editor;
};

const topTypes = (editor: Editor) => editor.getJSON().content?.map(({ type }) => type);

describe("integration block items", () => {
  it("shows a block that needs no input at once while the app creates it", () => {
    const editor = chooseBlock(false);

    expect(topTypes(editor)).toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(editor.getText()).not.toContain(COMMAND);
  });

  it("keeps the typed command while the props form collects input", () => {
    const editor = chooseBlock(true);

    expect(topTypes(editor)).not.toContain(INTEGRATION_BLOCK_PLACEHOLDER);
    expect(editor.getText()).toBe(COMMAND);
  });
});
