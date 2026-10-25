import type { CallEchoKind } from "$lib/components/calls/types";
import CheckCheck from "@lucide/svelte/icons/check-check";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import Clock from "@lucide/svelte/icons/clock";
import DoorOpen from "@lucide/svelte/icons/door-open";
import EqualNot from "@lucide/svelte/icons/equal-not";
import Hash from "@lucide/svelte/icons/hash";
import ListPlus from "@lucide/svelte/icons/list-plus";
import Phone from "@lucide/svelte/icons/phone";
import UserRoundX from "@lucide/svelte/icons/user-round-x";
import { describe, expect, it } from "vitest";
import { echoGlyph, echoKindLabel } from "./echoGlyph";

const KINDS: readonly CallEchoKind[] = [
  "decision",
  "commitment",
  "pastCall",
  "kept",
  "missing",
  "guest",
  "request",
  "figure",
  "consistency",
];

describe("echoGlyph", () => {
  it("gives each kind of echo its own glyph", () => {
    expect(KINDS.map(echoGlyph)).toEqual([
      CheckCheck,
      Clock,
      Phone,
      CircleCheck,
      UserRoundX,
      DoorOpen,
      ListPlus,
      Hash,
      EqualNot,
    ]);
  });
});

describe("echoKindLabel", () => {
  it("names each kind for screen readers", () => {
    expect(KINDS.map((kind) => echoKindLabel(kind, "call"))).toEqual([
      "Settled",
      "Still open",
      "Earlier call",
      "Kept",
      "Missing",
      "Guest",
      "Asked",
      "Quoted",
      "Told elsewhere",
    ]);
  });
});
