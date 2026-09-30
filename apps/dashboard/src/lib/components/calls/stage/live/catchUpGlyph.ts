import type { CallLiveItemKind } from "$lib/components/calls/types";
import CircleArrowRight from "@lucide/svelte/icons/circle-arrow-right";
import Handshake from "@lucide/svelte/icons/handshake";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const catchUpGlyph = (kind: CallLiveItemKind) =>
  Match.value(kind).pipe(
    Match.when("agreement", () => Handshake),
    Match.when("action", () => CircleArrowRight),
    Match.when("ask", () => ListPlus),
    Match.when("note", () => NotebookPen),
    Match.exhaustive,
  );

export const catchUpKindLabel = (kind: CallLiveItemKind) =>
  Match.value(kind).pipe(
    Match.when("agreement", () => m.calls_catchup_kind_agreement()),
    Match.when("action", () => m.calls_catchup_kind_action()),
    Match.when("ask", () => m.calls_catchup_kind_ask()),
    Match.when("note", () => m.calls_catchup_kind_note()),
    Match.exhaustive,
  );
