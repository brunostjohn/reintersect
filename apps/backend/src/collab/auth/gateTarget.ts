import type { StoryPassageRange } from "@reintersect/story-doc";
import type {
  StoryPassageGateRun,
  StoryPassageText,
  TextAnchor,
  TextRange,
} from "@reintersect/tiptap/isomorphic";
import type { Node } from "@tiptap/pm/model";
import type { StoryGateCommand, StoryGateRefusedReason } from "#collab/auth/rpc";
import {
  canonicalStoryPassage,
  passageGateRunAround,
  storyBlocksById,
  storyPassageAnchor,
  storyPassageText,
} from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashMap, Option, pipe } from "effect";

const HIDDEN_PLACEHOLDERS: ReadonlyArray<string> = [
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
];

export interface StoryGateTarget {
  readonly blockIds: ReadonlyArray<string>;
  readonly ranges: ReadonlyArray<StoryPassageRange>;
  readonly touchedBlockIds: ReadonlyArray<string>;
}

export interface StoryGateTargetOptions {
  readonly view: Node;
  readonly command: StoryGateCommand;
}

interface PassageCandidate {
  readonly range: TextRange;
  readonly run: StoryPassageGateRun;
  readonly context: boolean;
}

const holdsHidden = (node: Node): boolean =>
  Array.contains(HIDDEN_PLACEHOLDERS, node.type.name) || Array.some(node.children, holdsHidden);

const occurrenceStarts = (text: string, exact: string) =>
  Array.unfold(text.indexOf(exact), (from) =>
    from < 0 ? Option.none() : Option.some([from, text.indexOf(exact, from + 1)] as const),
  );

const contextMatches = (passage: StoryPassageText, anchor: TextAnchor, candidate: TextRange) =>
  passage.text.slice(Math.max(0, candidate.start - anchor.prefix.length), candidate.start) ===
    anchor.prefix &&
  passage.text.slice(candidate.end, candidate.end + anchor.suffix.length) === anchor.suffix;

const passageCandidates = (passage: StoryPassageText, anchor: TextAnchor) =>
  Array.filterMap(occurrenceStarts(passage.text, anchor.exact), (start) => {
    const range = { start, end: start + anchor.exact.length };

    return Option.map(
      passageGateRunAround(passage.spans, range),
      (run): PassageCandidate => ({ range, run, context: contextMatches(passage, anchor, range) }),
    );
  });

const onlyCandidate = (candidates: ReadonlyArray<PassageCandidate>) =>
  Option.filter(Array.head(candidates), () => candidates.length === 1);

const selectedPassage = (passage: StoryPassageText, anchor: TextAnchor) => {
  const candidates = passageCandidates(passage, anchor);

  return pipe(
    onlyCandidate(candidates),
    Option.orElse(() =>
      onlyCandidate(Array.filter(candidates, ({ range }) => range.start === anchor.start)),
    ),
    Option.orElse(() => onlyCandidate(Array.filter(candidates, ({ context }) => context))),
  );
};

interface PassageRangeOptions {
  readonly blockId: string;
  readonly block: Node;
  readonly anchor: TextAnchor;
}

const passageRange = ({ blockId, block, anchor }: PassageRangeOptions) => {
  const passage = storyPassageText(block);

  return pipe(
    selectedPassage(passage, anchor),
    Option.map(({ run, range }) => ({
      selected: range,
      range: storyPassageAnchor({ blockId, text: passage.text, run, range }),
    })),
    Option.filter(({ selected, range }) =>
      Option.exists(
        canonicalStoryPassage(passage, range),
        (match) => match.range.start === selected.start,
      ),
    ),
    Option.map(({ range }): StoryPassageRange => range),
    Either.fromOption((): StoryGateRefusedReason => "rangeAmbiguous"),
  );
};

export const storyGateTarget = ({ view, command }: StoryGateTargetOptions) => {
  const blocks = storyBlocksById(view);
  const visibleBlock = (blockId: string) =>
    Either.fromOption(
      Option.map(HashMap.get(blocks, blockId), ({ node }) => node),
      (): StoryGateRefusedReason => "targetHidden",
    );

  return Either.gen(function* () {
    const whole = yield* Either.all(
      Array.map(command.blockIds, (blockId) =>
        pipe(
          visibleBlock(blockId),
          Either.filterOrLeft(
            (node) => !holdsHidden(node),
            (): StoryGateRefusedReason => "targetHidden",
          ),
          Either.map((node) => [blockId, ...HashMap.keys(storyBlocksById(node))]),
        ),
      ),
    );
    const ranges = yield* Either.all(
      Array.map(command.ranges, ({ blockId, anchor }) =>
        Either.flatMap(visibleBlock(blockId), (block) => passageRange({ blockId, block, anchor })),
      ),
    );

    return {
      blockIds: command.blockIds,
      ranges,
      touchedBlockIds: Array.dedupe([
        ...Array.flatten(whole),
        ...Array.map(ranges, ({ blockId }) => blockId),
      ]),
    } satisfies StoryGateTarget;
  });
};
