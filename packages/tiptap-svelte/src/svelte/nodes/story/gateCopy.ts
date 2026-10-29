import type { StoryGateLabel } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Match, Option, pipe } from "effect";

export const storyGateChipText = (gateLabel: StoryGateLabel | undefined) =>
  pipe(
    Option.fromNullable(gateLabel),
    Option.match({
      onNone: () => m.editor_stories_gate_private(),
      onSome: ({ kind, label }) =>
        Match.value(kind).pipe(
          Match.when("circle", () => m.editor_stories_gate_circle({ circle: label })),
          Match.when("pair", () => m.editor_stories_gate_pair({ person: label })),
          Match.when("agentChat", () => m.editor_stories_gate_agent_chat({ conversation: label })),
          Match.when("member", () => m.editor_stories_gate_member()),
          Match.exhaustive,
        ),
    }),
  );

export const storyGateTooltipText = (gateLabel: StoryGateLabel | undefined) =>
  pipe(
    Option.fromNullable(gateLabel),
    Option.match({
      onNone: () => m.editor_stories_gate_tooltip_private(),
      onSome: ({ kind, label }) =>
        Match.value(kind).pipe(
          Match.when("circle", () => m.editor_stories_gate_tooltip_circle({ circle: label })),
          Match.when("pair", () => m.editor_stories_gate_tooltip_pair({ person: label })),
          Match.when("agentChat", () =>
            m.editor_stories_gate_tooltip_agent_chat({ conversation: label }),
          ),
          Match.when("member", () => m.editor_stories_gate_tooltip_member()),
          Match.exhaustive,
        ),
    }),
  );
