import type { Editor, Range } from "@tiptap/core";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { expect, it, vi } from "vitest";
import { createAgentSlashCommands } from "$lib/components/agents/composer/slashCommands";

const SLASH_RANGE: Range = { from: 3, to: 9 };

const reintersect = () => AGENT_CAPABILITIES.reintersect;

const fakeEditor = () => {
  const run = vi.fn();
  const deleteRange = vi.fn(() => ({ run }));
  const focus = vi.fn(() => ({ deleteRange }));
  const editor = { chain: () => ({ focus }) } as unknown as Editor;

  return { editor, deleteRange, run };
};

it("marks the compact command available when there is something to compact", () => {
  const items = createAgentSlashCommands({
    compact: vi.fn(),
    canCompact: () => true,
    capabilities: reintersect,
  });

  expect(items).toHaveLength(1);
  expect(items[0].title).toBe("Compact context");
  expect(items[0].available?.()).toBe(true);
});

it("marks the compact command unavailable when there is nothing to compact", () => {
  const items = createAgentSlashCommands({
    compact: vi.fn(),
    canCompact: () => false,
    capabilities: reintersect,
  });

  expect(items).toHaveLength(1);
  expect(items[0].available?.()).toBe(false);
});

it("deletes the slash range and compacts once when the command runs", () => {
  const compact = vi.fn();
  const items = createAgentSlashCommands({
    compact,
    canCompact: () => true,
    capabilities: reintersect,
  });
  const { editor, deleteRange, run } = fakeEditor();

  items[0].command({ editor, range: SLASH_RANGE });

  expect(deleteRange).toHaveBeenCalledWith(SLASH_RANGE);
  expect(run).toHaveBeenCalledTimes(1);
  expect(compact).toHaveBeenCalledTimes(1);
});

it.each([
  ["claudeCode", true],
  ["codex", false],
] as const)("offers compact to a %s conversation: %s", (type, offered) => {
  const items = createAgentSlashCommands({
    compact: vi.fn(),
    canCompact: () => true,
    capabilities: () => AGENT_CAPABILITIES[type],
  });

  expect(items[0].available?.()).toBe(offered);
});

it("follows the agent as it changes after the menu is built", () => {
  const current = { type: "reintersect" as "reintersect" | "codex" };
  const items = createAgentSlashCommands({
    compact: vi.fn(),
    canCompact: () => true,
    capabilities: () => AGENT_CAPABILITIES[current.type],
  });

  expect(items[0].available?.()).toBe(true);
  current.type = "codex";
  expect(items[0].available?.()).toBe(false);
});
