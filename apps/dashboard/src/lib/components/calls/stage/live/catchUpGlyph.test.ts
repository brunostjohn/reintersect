import type { CallLiveItemKind } from "$lib/components/calls/types";
import CircleArrowRight from "@lucide/svelte/icons/circle-arrow-right";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { describe, expect, it } from "vitest";
import { catchUpGlyph, catchUpKindLabel } from "./catchUpGlyph";

const KINDS: readonly CallLiveItemKind[] = ["agreement", "action", "ask", "note"];

describe("catchUpGlyph", () => {
  it("marks agreements, actions, asks and notes apart", () => {
    expect(KINDS.map(catchUpGlyph)).toEqual([Handshake, CircleArrowRight, ListPlus, NotebookPen]);
  });
});

describe("catchUpKindLabel", () => {
  it("names each kind for screen readers", () => {
    expect(KINDS.map(catchUpKindLabel)).toEqual(["Agreed", "To do", "Asked", "Note for you"]);
  });
});
