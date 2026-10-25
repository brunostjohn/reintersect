import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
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
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const echoGlyph = (kind: CallEchoKind) =>
  Match.value(kind).pipe(
    Match.when("decision", () => CheckCheck),
    Match.when("commitment", () => Clock),
    Match.when("pastCall", () => Phone),
    Match.when("kept", () => CircleCheck),
    Match.when("missing", () => UserRoundX),
    Match.when("guest", () => DoorOpen),
    Match.when("request", () => ListPlus),
    Match.when("figure", () => Hash),
    Match.when("consistency", () => EqualNot),
    Match.exhaustive,
  );

export const echoKindLabel = (kind: CallEchoKind, noun: CallNoun) =>
  Match.value(kind).pipe(
    Match.when("decision", () => m.calls_panel_echo_kind_settled()),
    Match.when("commitment", () => m.calls_panel_echo_kind_still_open()),
    Match.when("pastCall", () => m.calls_panel_echo_kind_earlier_call({ noun })),
    Match.when("kept", () => m.calls_panel_echo_kind_kept()),
    Match.when("missing", () => m.calls_catchup_echo_kind_missing()),
    Match.when("guest", () => m.calls_catchup_echo_kind_guest()),
    Match.when("request", () => m.calls_panel_echo_kind_request()),
    Match.when("figure", () => m.calls_relationships_echo_kind_figure()),
    Match.when("consistency", () => m.calls_relationships_echo_kind_consistency()),
    Match.exhaustive,
  );
