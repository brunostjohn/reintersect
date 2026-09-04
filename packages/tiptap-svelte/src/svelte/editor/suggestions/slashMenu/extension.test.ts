// @vitest-environment jsdom

import type { SuggestionOptions } from "@tiptap/suggestion";
import type { SlashMenuItem } from "./types";
import Code from "@lucide/svelte/icons/code";
import { EditorIdExtension } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, expect, it, vi } from "vitest";
import { SlashCommandExtension } from "./extension";

const { capturedOptions } = vi.hoisted(() => ({
  capturedOptions: [] as SuggestionOptions<SlashMenuItem>[],
}));

vi.mock("@reintersect/ui", () => ({
  COMPACT_MENU_CONTENT_CLASS: "compact-menu-content",
  cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" "),
}));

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

const suggestionItems = (items: SlashMenuItem[]) => {
  const editor = new Editor({
    content: "<p></p>",
    element: document.createElement("div"),
    extensions: [StarterKit, EditorIdExtension, SlashCommandExtension.configure({ items })],
  });
  editors.push(editor);

  const computeItems = capturedOptions.filter(({ char }) => char === "/").at(-1)?.items;
  if (!computeItems) throw new Error("Slash command suggestion options were never captured");

  return (query: string) => computeItems({ query, editor });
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
