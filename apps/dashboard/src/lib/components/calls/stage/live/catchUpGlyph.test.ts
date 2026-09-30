import type { CallMomentKind } from "$lib/components/calls/types";
import AtSign from "@lucide/svelte/icons/at-sign";
import Clock from "@lucide/svelte/icons/clock";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { describe, expect, it } from "vitest";
import { catchUpGlyph, catchUpKindLabel } from "./catchUpGlyph";

const KINDS: readonly CallMomentKind[] = ["agreement", "promise", "mention", "note", "request"];

describe("catchUpGlyph", () => {
  it("marks agreements, promises, mentions, notes and requests apart", () => {
    expect(KINDS.map(catchUpGlyph)).toEqual([Handshake, Clock, AtSign, NotebookPen, ListPlus]);
  });
});

describe("catchUpKindLabel", () => {
  it("names each kind for screen readers", () => {
    expect(KINDS.map(catchUpKindLabel)).toEqual([
      "Agreed",
      "Promised",
      "Mentioned you",
      "Note for you",
      "Asked",
    ]);
  });
});
