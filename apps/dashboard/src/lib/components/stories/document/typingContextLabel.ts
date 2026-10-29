import type { StoryGateLabel } from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryAudienceKind,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Match, Option, pipe } from "effect";

export interface StoryAudienceRow {
  readonly audienceKind: StoryAudienceKind;
  readonly audienceTeamId: string | null;
  readonly audiencePairAId: string | null;
  readonly audiencePairBId: string | null;
  readonly audienceAgentConversationId: string | null;
  readonly audienceMemberId: string | null;
}

interface StoryTypingTextOptions {
  readonly gated: boolean;
  readonly gateLabel: StoryGateLabel | undefined;
  readonly workspaceName: string;
}

const gateOf = (id: string | null, gate: (id: string) => StoryGate) =>
  pipe(Option.fromNullable(id), Option.map(gate), Option.getOrNull);

export const storyAudienceGate = (story: StoryAudienceRow) =>
  Match.value(story.audienceKind).pipe(
    Match.when("workspace", (): StoryGate | null => null),
    Match.when("circle", () => gateOf(story.audienceTeamId, circleStoryGate)),
    Match.when("agentChat", () => gateOf(story.audienceAgentConversationId, agentChatStoryGate)),
    Match.when("member", () => gateOf(story.audienceMemberId, memberStoryGate)),
    Match.when("pair", () =>
      pipe(
        Option.all([
          Option.fromNullable(story.audiencePairAId),
          Option.fromNullable(story.audiencePairBId),
        ]),
        Option.map(([memberA, memberB]) => pairStoryGate(memberA, memberB)),
        Option.getOrNull,
      ),
    ),
    Match.exhaustive,
  );

export const storyTypingText = ({ gated, gateLabel, workspaceName }: StoryTypingTextOptions) => {
  if (!gated) return m.stories_document_typing_everyone({ workspace: workspaceName });

  return Option.match(Option.fromNullable(gateLabel), {
    onNone: () => m.stories_document_typing_private(),
    onSome: ({ kind, label }) =>
      Match.value(kind).pipe(
        Match.when("circle", () => m.stories_document_typing_circle({ circle: label })),
        Match.when("pair", () => m.stories_document_typing_pair({ person: label })),
        Match.when("agentChat", () =>
          m.stories_document_typing_agent_chat({ conversation: label }),
        ),
        Match.when("member", () => m.stories_document_typing_member()),
        Match.exhaustive,
      ),
  });
};
