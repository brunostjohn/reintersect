// @vitest-environment jsdom

import type { GranolaReferenceDetails } from "@reintersect/effect/schema";
import type { FrecencyData } from "@reintersect/frecency";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { ExternalReference } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connectorRecordOf } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import Harness from "./GranolaSearchHarness.test.svelte";
import { granolaSearchQuery } from "./searchQueries";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: FacehashAvatar } = await import(
      "#svelte/nodes/externalReference/FacehashAvatarStub.test.svelte"
    );

    return {
      COMPACT_MENU_CONTENT_CLASS: "compact-menu",
      buttonVariants: () => "button",
      FacehashAvatar,
      cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));

const noteOf = (
  id: string,
  title: string,
  folders: readonly string[],
  attendees: readonly string[] = [],
): GranolaReferenceDetails => ({
  provider: "granola",
  identifier: id,
  url: `https://notes.granola.ai/d/${id}`,
  title,
  description: null,
  folderNames: folders,
  attendees: attendees.map((name) => ({ name })),
  startedAt: "2026-09-18T09:00:00.000Z",
  durationMinutes: 30,
});

const weekly = noteOf(
  "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
  "Weekly product sync",
  ["Product", "Leadership", "Design"],
  ["Ada Lovelace", "Grace Hopper"],
);
const roadmap = noteOf("8c11a7d2-64bf-4e0a-8d33-1f7c9b5e2a61", "Roadmap review", ["Leadership"]);
const standup = noteOf("5d92c4a1-7e30-42bb-9f18-0a6b3c7d2e54", "Standup notes", []);

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Editor[] = [];

const workspaces = { count: 0 };

const nextScope = () => {
  workspaces.count += 1;

  return `workspace-${workspaces.count}`;
};

const WITHIN_THREE_HOURS = 60_000;
const WITHIN_SEVEN_DAYS = 4 * 24 * 60 * 60 * 1000;

const frecencyKey = (scope: string) => `frecency_external-reference:granola:${scope}`;

const pickedAt = (note: GranolaReferenceDetails, agos: readonly number[]) => ({
  id: connectorRecordOf(note).externalRef,
  timesSelected: agos.length,
  selectedAt: agos.map((ago) => Date.now() - ago),
});

const seedFrecency = (scope: string, queries: FrecencyData["queries"]) =>
  localStorage.setItem(
    frecencyKey(scope),
    JSON.stringify({ queries, selections: {}, recentSelections: [] } satisfies FrecencyData),
  );

const storedFrecency = (scope: string): FrecencyData | null =>
  JSON.parse(localStorage.getItem(frecencyKey(scope)) ?? "null");

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

interface SetupOptions {
  initialQuery?: string;
  rows?: ReturnType<typeof connectorRecordOf>[];
  settingsHref?: string | null;
  scopeKey?: string;
}

const setup = ({
  initialQuery = "weekly",
  rows,
  settingsHref = null,
  scopeKey = nextScope(),
}: SetupOptions = {}) => {
  const adapter: ExternalReferenceAdapter = {
    onReferenceInserted: vi.fn(),
    resolve: vi.fn(async () => weekly),
    scopeKey: vi.fn(() => scopeKey),
    settingsHref: () => settingsHref ?? undefined,
    accountSettingsHref: () => undefined,
  };
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, ExternalReference().baseNodeCreate()],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: `/granola ${initialQuery}` }] },
      ],
    },
  });
  editors.push(editor);
  const dismiss = vi.fn();
  const queries: unknown[] = [];
  const component = mount(Harness, {
    target: document.body,
    props: {
      editor,
      adapter,
      initialQuery,
      rows: rows ?? [connectorRecordOf(weekly), connectorRecordOf(roadmap)],
      dismiss,
      onQuery: (args: unknown) => queries.push(args),
    },
  });
  mounted.push(component);
  flushSync();

  return { adapter, component, dismiss, editor, queries };
};

const items = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));

const noteIds = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"][id*="-note-"]')).map((row) =>
    row.id.slice(row.id.indexOf("-note-") + "-note-".length),
  );

it("parses the slash command query", () => {
  expect(granolaSearchQuery("granola weekly")).toBe("weekly");
  expect(granolaSearchQuery("granola")).toBe("");
  expect(granolaSearchQuery("linear REI-1")).toBeUndefined();
});

it("lists notes with their date, two folders and the attendee count", () => {
  setup();

  const rows = items();
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain("Weekly product sync");
  expect(rows[0]?.textContent).toContain("Sep 18");
  expect(rows[0]?.textContent).toContain("Product");
  expect(rows[0]?.textContent).toContain("Leadership");
  expect(rows[0]?.textContent).not.toContain("Design");
  expect(rows[0]?.textContent).toContain("+1");
  expect(rows[1]?.textContent).toContain("Roadmap review");
});

it("renders one selectable note when note and document records share a target", () => {
  const document = connectorRecordOf(weekly);
  const note = { ...document, id: "note-record", externalRef: "granola:note:not_shared" };
  const { component, editor, dismiss } = setup({
    rows: [document, note, connectorRecordOf(roadmap)],
  });

  expect(noteIds()).toEqual([weekly.identifier, roadmap.identifier]);
  expect(items()[0]?.textContent).toContain(weekly.title);
  component.key("ArrowDown");
  component.key("Enter");
  flushSync();

  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { provider: "granola", identifier: roadmap.identifier, url: roadmap.url },
  });
  expect(dismiss).toHaveBeenCalledOnce();
});

it("stacks up to three attendee avatars on a row", () => {
  setup({
    rows: [
      connectorRecordOf(
        noteOf(
          "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
          "Weekly product sync",
          ["Product"],
          ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson"],
        ),
      ),
    ],
  });

  const [row] = items();
  expect(row?.querySelectorAll("[data-testid='facehash']")).toHaveLength(3);
  expect(row?.textContent).toContain("+1");
});

it("asks Zero for the twenty most recent notes on an empty query", () => {
  const { queries } = setup({ initialQuery: "" });

  expect(queries.at(-1)).toEqual({ provider: "Granola", query: "", limit: 20 });
  expect(items()).toHaveLength(2);
});

it("debounces the query it hands to Zero", async () => {
  const { component, queries } = setup();

  expect(queries.at(-1)).toEqual({ provider: "Granola", query: "weekly", limit: 20 });

  component.updateQuery("road");
  flushSync();

  expect(queries.at(-1)).toEqual({ provider: "Granola", query: "weekly", limit: 20 });
  expect(document.body.textContent).toContain("Searching your Granola notes");

  await vi.waitFor(() =>
    expect(queries.at(-1)).toEqual({ provider: "Granola", query: "road", limit: 20 }),
  );
});

it("inserts the chosen note and reports the insertion", () => {
  const { adapter, dismiss, editor } = setup();

  items()[1]?.click();
  flushSync();

  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { provider: "granola", identifier: roadmap.identifier, url: roadmap.url },
  });
  expect(adapter.onReferenceInserted).toHaveBeenCalledExactlyOnceWith({
    provider: "granola",
    source: "search",
    display: "chip",
    url: roadmap.url,
  });
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it("refuses to insert once the composer no longer holds the command", () => {
  const { adapter, editor } = setup();
  editor.commands.setContent({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "something else" }] }],
  });
  flushSync();

  items()[0]?.click();
  flushSync();

  expect(editor.getText()).toBe("something else");
  expect(adapter.onReferenceInserted).not.toHaveBeenCalled();
});

it("skips rows that carry no addressable note", () => {
  const stray = { ...connectorRecordOf(weekly), url: "https://example.com/not-a-note" };
  setup({ rows: [stray, connectorRecordOf(roadmap)] });

  const rows = items();
  expect(rows).toHaveLength(1);
  expect(rows[0]?.textContent).toContain("Roadmap review");
});

it("says so when nothing matches", () => {
  setup({ rows: [] });

  expect(document.body.textContent).toContain("No matching notes");
  expect(items()).toHaveLength(0);
});

it("offers admins the workspace settings when no notes exist at all", () => {
  setup({ initialQuery: "", rows: [], settingsHref: "/settings/workspace/integrations" });

  expect(document.body.textContent).toContain("No Granola notes yet");
  expect(document.querySelector('a[href="/settings/workspace/integrations"]')).not.toBeNull();
});

it("moves the selection with the arrow keys and inserts on Enter", () => {
  const { component, editor } = setup();

  component.key("ArrowDown");
  flushSync();

  expect(items()[1]?.className).toContain("bg-muted/50");

  component.key("Enter");
  flushSync();

  expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
    type: "externalReference",
    attrs: { identifier: roadmap.identifier },
  });
});

it("dismisses on Escape without touching the composer", () => {
  const { component, dismiss, editor } = setup();

  expect(component.key("Escape")).toBe(true);
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(editor.getText()).toBe("/granola weekly");
});

it("lifts a picked note above the search order on the next search of the same term", () => {
  const workspace = nextScope();
  seedFrecency(workspace, { weekly: [pickedAt(roadmap, [WITHIN_THREE_HOURS])] });
  setup({
    scopeKey: workspace,
    rows: [connectorRecordOf(weekly), connectorRecordOf(roadmap), connectorRecordOf(standup)],
  });

  expect(noteIds()).toEqual([roadmap.identifier, weekly.identifier, standup.identifier]);
});

it("lifts a picked note when the typed term is a shorter form of the picked term", () => {
  const workspace = nextScope();
  seedFrecency(workspace, { weekly: [pickedAt(roadmap, [WITHIN_THREE_HOURS])] });
  setup({
    initialQuery: "week",
    scopeKey: workspace,
    rows: [connectorRecordOf(weekly), connectorRecordOf(roadmap), connectorRecordOf(standup)],
  });

  expect(noteIds()).toEqual([roadmap.identifier, weekly.identifier, standup.identifier]);
});

it("orders two picked notes by their frecency score and keeps the rest in search order", () => {
  const workspace = nextScope();
  seedFrecency(workspace, {
    weekly: [
      pickedAt(standup, [WITHIN_SEVEN_DAYS]),
      pickedAt(roadmap, [WITHIN_THREE_HOURS, WITHIN_THREE_HOURS]),
    ],
  });
  setup({
    scopeKey: workspace,
    rows: [connectorRecordOf(weekly), connectorRecordOf(roadmap), connectorRecordOf(standup)],
  });

  expect(noteIds()).toEqual([roadmap.identifier, standup.identifier, weekly.identifier]);
});

it("ignores picks recorded under another workspace", () => {
  seedFrecency(nextScope(), { weekly: [pickedAt(roadmap, [WITHIN_THREE_HOURS])] });
  setup({
    rows: [connectorRecordOf(weekly), connectorRecordOf(roadmap), connectorRecordOf(standup)],
  });

  expect(noteIds()).toEqual([weekly.identifier, roadmap.identifier, standup.identifier]);
});

it("records the inserted note under the term that was on screen", () => {
  const workspace = nextScope();
  setup({ scopeKey: workspace });

  items()[1]?.click();
  flushSync();

  const stored = storedFrecency(workspace);
  expect(stored?.queries.weekly?.map((selection) => selection.id)).toEqual([
    connectorRecordOf(roadmap).externalRef,
  ]);
  expect(Object.keys(stored?.selections ?? {})).toEqual([connectorRecordOf(roadmap).externalRef]);
});

it("keeps the search order when localStorage refuses to read", () => {
  const workspace = nextScope();
  seedFrecency(workspace, { weekly: [pickedAt(roadmap, [WITHIN_THREE_HOURS])] });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => {
    if (key.startsWith("frecency_")) throw new Error("storage is unavailable");

    return null;
  });
  setup({
    scopeKey: workspace,
    rows: [connectorRecordOf(weekly), connectorRecordOf(roadmap), connectorRecordOf(standup)],
  });

  expect(noteIds()).toEqual([weekly.identifier, roadmap.identifier, standup.identifier]);
});

it("keeps result touch gestures native inside the bounded suggestion scroller", async () => {
  const { editor, dismiss } = setup();
  await vi.waitFor(() => expect(document.body.textContent).toContain(weekly.title));
  const row = document.querySelector<HTMLButtonElement>('button[role="menuitem"]');
  expect(row).not.toBeNull();
  expect(row?.closest("[data-vaul-no-drag]")).not.toBeNull();
  expect(row?.closest("[data-scroll-area-viewport]")).not.toBeNull();
  const before = editor.getText();
  const touch = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  Object.defineProperty(touch, "pointerType", { value: "touch" });
  expect(row?.dispatchEvent(touch)).toBe(true);
  expect(editor.getText()).toBe(before);
  expect(dismiss).not.toHaveBeenCalled();
  row?.click();
  expect(dismiss).toHaveBeenCalledOnce();
  expect(editor.getJSON().content?.[0]?.content?.[0]?.type).toBe("externalReference");
});
