import type { Hit } from "meilisearch";
import type { CirclesById } from "./hitAdapters";
import type { SnippetToken, StorySearchResult } from "./types";
import { m } from "@reintersect/copy/messages";
import { decodeStoryGate, ParsedStoryGate, StoryPhaseSchema } from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";
import { resultKey } from "./types";

export const STORY_HIGHLIGHT_PRE_TAG = "\uE000";
export const STORY_HIGHLIGHT_POST_TAG = "\uE001";

const HIGHLIGHTED_PART = /(\uE000[^\uE001]*\uE001)/u;

const MeiliStory = Schema.Struct({
  storyId: Schema.String,
  gate: Schema.NullOr(Schema.String),
  emoji: Schema.NullOr(Schema.String),
  title: Schema.String,
  phase: StoryPhaseSchema,
  whereStands: Schema.NullOr(Schema.String),
  _formatted: Schema.optional(
    Schema.Struct({
      text: Schema.optional(Schema.NullOr(Schema.String)),
      whereStands: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

const tokenOf = (part: string): SnippetToken =>
  part.startsWith(STORY_HIGHLIGHT_PRE_TAG)
    ? { text: part.slice(1, -1), highlighted: true }
    : { text: part, highlighted: false };

const highlightTokens = (text: string) =>
  Array.filter(Array.map(text.split(HIGHLIGHTED_PART), tokenOf), ({ text: part }) => part !== "");

const matched = (tokens: readonly SnippetToken[]): boolean =>
  Array.some(tokens, (token) => token.highlighted);

const lockLabelOf = (gate: string, circles: CirclesById | undefined) =>
  pipe(
    decodeStoryGate(gate),
    Option.flatMap(
      ParsedStoryGate.$match({
        Circle: ({ teamId }) =>
          Option.map(Option.fromNullable(circles?.get(teamId)), ({ name }) =>
            m.editor_stories_gate_tooltip_circle({ circle: name }),
          ),
        Member: () => Option.some(m.editor_stories_gate_tooltip_member()),
        Pair: () => Option.none<string>(),
        AgentChat: () => Option.none<string>(),
      }),
    ),
    Option.getOrElse(() => m.editor_stories_gate_tooltip_private()),
  );

export const toStory = (hit: Hit, circles: CirclesById | undefined) =>
  Schema.decodeUnknownOption(MeiliStory)(hit).pipe(
    Option.map((story): StorySearchResult => {
      const where = Option.map(
        Option.fromNullable(story._formatted?.whereStands ?? story.whereStands),
        highlightTokens,
      );
      const body = pipe(
        Option.fromNullable(story._formatted?.text),
        Option.map(highlightTokens),
        Option.filter(matched),
      );
      const snippet = pipe(
        Option.filter(where, matched),
        Option.orElse(() => body),
        Option.orElse(() => where),
        Option.filter((tokens) => tokens.length > 0),
      );

      return {
        key: resultKey("story", story.storyId),
        kind: "story",
        id: story.storyId,
        title: story.title.trim() || m.stories_untitled(),
        context: m.circle_chat_status_phase({ phase: story.phase }),
        emoji: story.emoji,
        phase: story.phase,
        whereStands: story.whereStands,
        lockLabel: Option.getOrNull(
          Option.map(Option.fromNullable(story.gate), (gate) => lockLabelOf(gate, circles)),
        ),
        meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
        snippet: Option.getOrUndefined(snippet),
      };
    }),
  );
