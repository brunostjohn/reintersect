import type { StoryGateLabel } from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import { Match, Option, pipe } from "effect";

export const storyHistoryGateText = (gateLabel: StoryGateLabel | undefined) =>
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
