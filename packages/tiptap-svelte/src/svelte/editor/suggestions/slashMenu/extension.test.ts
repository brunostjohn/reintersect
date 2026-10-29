// @vitest-environment jsdom

import type { SuggestionOptions } from "@tiptap/suggestion";
import type { SlashMenuItem } from "./types";
import Code from "@lucide/svelte/icons/code";
import { m } from "@reintersect/copy/messages";
import { EditorIdExtension, getBaseExtensions, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { SuggestionPluginKey } from "@tiptap/suggestion";
import { afterEach, expect, it, vi } from "vitest";
import { cellPosition, tableJson } from "#svelte/nodes/table/__test__/tableFixtures.ts";
import { getSvelteTableExtensions } from "#svelte/nodes/table/extension.ts";
import { tableSlashItem } from "#svelte/nodes/table/slashItem.ts";
import { SlashCommandExtension } from "./extension";

const { capturedOptions } = vi.hoisted(() => ({
  capturedOptions: [] as SuggestionOptions<SlashMenuItem>[],
}));

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    COMPACT_MENU_CONTENT_CLASS: "compact-menu-content",
    cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});

vi.mock("@tiptap/suggestion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/suggestion")>();

  return {
    ...actual,
    default: (options: SuggestionOptions<SlashMenuItem>) => {
      capturedOptions.push(options);

      return actual.default(options);
    },
  };
});

interface MenuItemOptions {
  title: string;
  available?: () => boolean;
}

const menuItem = ({ title, available }: MenuItemOptions): SlashMenuItem => ({
  title,
  description: `${title} block`,
  alias: [title.toLowerCase()],
  icon: Code,
  available,
  command: () => undefined,
});

const editors: Editor[] = [];

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()?.destroy();
  }
});

const itemsIn = (editor: Editor) => {
  const computeItems = capturedOptions.filter(({ char }) => char === "/").at(-1)?.items;
  if (!computeItems) throw new Error("Slash command suggestion options were never captured");

  return (query: string) => computeItems({ query, editor });
};

const suggestionItems = (items: SlashMenuItem[], contexts = new Map<unknown, unknown>()) => {
  const editor = new Editor({
    content: "<p></p>",
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      EditorIdExtension,
      SlashCommandExtension.configure({ contexts, items }),
    ],
  });
  editors.push(editor);

  return itemsIn(editor);
};

const tableEditor = (content: string | object) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [
      StarterKit,
      EditorIdExtension,
      SlashCommandExtension.configure({ contexts: new Map(), items: [] }),
      ...getSvelteTableExtensions(),
    ],
  });
  editors.push(editor);

  return editor;
};

const titles = async (result: SlashMenuItem[] | Promise<SlashMenuItem[]>) =>
  (await result).map(({ title }) => title);

it("omits items whose availability predicate returns false", async () => {
  const menuItems = suggestionItems([
    menuItem({ title: "Always" }),
    menuItem({ title: "Blocked", available: () => false }),
    menuItem({ title: "Allowed", available: () => true }),
  ]);

  expect(await titles(menuItems(""))).toEqual(["Always", "Allowed"]);
});

it("keeps unavailable items out of query matches", async () => {
  const menuItems = suggestionItems([
    menuItem({ title: "Compact", available: () => false }),
    menuItem({ title: "Code" }),
  ]);

  expect(await titles(menuItems("co"))).toEqual(["Code"]);
});

it("re-evaluates the availability predicate on every menu computation", async () => {
  const available = vi.fn(() => true);
  const menuItems = suggestionItems([
    menuItem({ title: "Always" }),
    menuItem({ title: "Compact", available }),
  ]);

  expect(await titles(menuItems(""))).toEqual(["Always", "Compact"]);

  available.mockReturnValue(false);

  expect(await titles(menuItems(""))).toEqual(["Always"]);
  expect(available).toHaveBeenCalledTimes(2);
});

const ADAPTER_KEY = Symbol.for("@reintersect/tiptap/external-reference-adapter");

const referenceContexts = ({ search = false, zero = false }) => {
  const contexts = new Map<unknown, unknown>([
    [
      ADAPTER_KEY,
      {
        resolve: async () => undefined,
        scopeKey: () => "workspace-1",
        settingsHref: () => undefined,
        accountSettingsHref: () => undefined,
        ...(search ? { searchQueryOptions: () => ({ queryKey: ["search"] }) } : {}),
      },
    ],
  ]);
  if (zero) contexts.set(ZERO_CONTEXT_KEY, {});

  return contexts;
};

it("offers no provider search without an adapter", async () => {
  expect(await titles(suggestionItems([])(""))).toEqual([]);
});

it("offers the Linear search once the adapter can search", async () => {
  expect(await titles(suggestionItems([], referenceContexts({}))(""))).toEqual([]);
  expect(await titles(suggestionItems([], referenceContexts({ search: true }))(""))).toEqual([
    "Linear",
  ]);
});

it("offers the Granola search once a Zero provider is above the editor", async () => {
  expect(await titles(suggestionItems([], referenceContexts({ zero: true }))(""))).toEqual([
    "Granola",
  ]);
  expect(
    await titles(suggestionItems([], referenceContexts({ search: true, zero: true }))("")),
  ).toEqual(["Granola", "Linear"]);
});

it("offers a table where the schema has tables and the caret is outside one", async () => {
  const editor = tableEditor({
    type: "doc",
    content: [tableJson({ rows: 1, columns: 1 }), { type: "paragraph" }],
  });
  const menuItems = itemsIn(editor);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);

  expect(await titles(menuItems(""))).toEqual([m.editor_tables_slash_title()]);
  expect(await titles(menuItems("spreadsheet"))).toEqual([m.editor_tables_slash_title()]);

  editor.commands.setTextSelection(cellPosition(editor, 0, 0) + 2);

  expect(await titles(menuItems(""))).toEqual([]);
});

it("keeps the slash menu out of nodes the host excludes", () => {
  const editor = new Editor({
    element: document.createElement("div"),
    content: {
      type: "doc",
      content: [
        { type: STORY_NODE.title, attrs: { emoji: null }, content: [{ type: "text", text: "T" }] },
        { type: "paragraph" },
      ],
    },
    extensions: [
      EditorIdExtension,
      ...getBaseExtensions({ type: "story" }),
      SlashCommandExtension.configure({
        contexts: new Map(),
        items: [],
        excludedNodes: [STORY_NODE.title],
      }),
    ],
  });
  editors.push(editor);

  const allow = capturedOptions.filter(({ char }) => char === "/").at(-1)?.allow;
  const allowedAt = (pos: number) => {
    editor.commands.setTextSelection(pos);

    return allow?.({ editor, state: editor.state, range: { from: pos, to: pos }, isActive: false });
  };

  expect(allowedAt(2)).toBe(false);
  expect(allowedAt(4)).toBe(true);
});

it("reads navigation keys before the gap cursor so ArrowDown works above a block", () => {
  const editor = new Editor({
    element: document.createElement("div"),
    content: "<p></p>",
    extensions: [
      EditorIdExtension,
      SlashCommandExtension.configure({ contexts: new Map(), items: [] }),
      StarterKit,
    ],
  });
  editors.push(editor);

  const { plugins } = editor.state;
  const slash = plugins.findIndex((plugin) => plugin.spec.key === SuggestionPluginKey);
  const gapCursor = plugins.findIndex((plugin) => plugin.props.createSelectionBetween);

  expect(slash).toBeGreaterThanOrEqual(0);
  expect(gapCursor).toBeGreaterThanOrEqual(0);
  expect(slash).toBeLessThan(gapCursor);
});

it("replaces the typed command with a table", () => {
  const editor = tableEditor("<p>/table</p>");

  tableSlashItem.command({ editor, range: { from: 1, to: 7 } });

  expect(editor.state.doc.firstChild?.type.name).toBe("table");
  expect(editor.state.doc.textContent).toBe("");
});
