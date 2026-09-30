import type { CallMomentKind } from "$lib/components/calls/types";
import AtSign from "@lucide/svelte/icons/at-sign";
import Clock from "@lucide/svelte/icons/clock";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const catchUpGlyph = (kind: CallMomentKind) =>
  Match.value(kind).pipe(
    Match.when("agreement", () => Handshake),
    Match.when("promise", () => Clock),
    Match.when("mention", () => AtSign),
    Match.when("note", () => NotebookPen),
    Match.when("request", () => ListPlus),
    Match.exhaustive,
  );

export const catchUpKindLabel = (kind: CallMomentKind) =>
  Match.value(kind).pipe(
    Match.when("agreement", () => m.calls_catchup_kind_agreement()),
    Match.when("promise", () => m.calls_catchup_kind_promise()),
    Match.when("mention", () => m.calls_catchup_kind_mention()),
    Match.when("note", () => m.calls_catchup_kind_note()),
    Match.when("request", () => m.calls_catchup_kind_request()),
    Match.exhaustive,
  );
