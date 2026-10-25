import type { MemoSummaryOpenItem, VoiceMemoResolved } from "@reintersect/voice";
import type { OpenExternalItem, OpenExternalItemsScope } from "#people/openExternalItems";
import type { LoadedVoiceMemo } from "./load.ts";
import type { MemoSpeakerRow } from "./speakers.ts";
import type { MemoTranscriptLine } from "./types.ts";
import { Array, HashMap, Option, pipe } from "effect";
import { COUNTERPART_KEPT_PHRASES } from "#calls/live/constants";
import { RECOMMITMENT_PHRASES } from "./constants.ts";
import { memoSpeakerName } from "./speakers.ts";

const CURLY_APOSTROPHE = /[\u2018\u2019]/gu;

const phrasePattern = (phrases: ReadonlyArray<string>) =>
  new RegExp(`(?:^|[^\\p{L}\\p{N}'])(?:${phrases.join("|")})(?:$|[^\\p{L}\\p{N}'])`, "u");

const DONE_PATTERN = phrasePattern(COUNTERPART_KEPT_PHRASES);

const RECOMMITMENT_PATTERN = phrasePattern(RECOMMITMENT_PHRASES);

export const recommitsWithoutDoing = (text: string) => {
  const spoken = text.replace(CURLY_APOSTROPHE, "'").toLowerCase();

  return RECOMMITMENT_PATTERN.test(spoken) && !DONE_PATTERN.test(spoken);
};

export const memoItemsScope = ({
  teamId,
  memberChatMessage,
}: Pick<LoadedVoiceMemo, "teamId" | "memberChatMessage">) =>
  Option.orElse(
    Option.map(
      Option.fromNullable(teamId),
      (circle): OpenExternalItemsScope => ({ _tag: "circle", teamId: circle }),
    ),
    () =>
      Option.map(
        Option.fromNullable(memberChatMessage),
        ({ fromMemberId, toMemberId }): OpenExternalItemsScope => ({
          _tag: "pair",
          memberIds: [fromMemberId, toMemberId],
        }),
      ),
  );

export interface MemoOpenCandidate extends MemoSummaryOpenItem {
  readonly item: OpenExternalItem;
}

export const memoExternalSpeakers = (speakers: ReadonlyArray<MemoSpeakerRow>) =>
  Array.filterMap(speakers, (speaker) => {
    const { index, personId, external, named } = memoSpeakerName(speaker);

    return pipe(
      Option.fromNullable(personId),
      Option.filter(() => named && external),
      Option.map((id) => ({ index, personId: id })),
    );
  });

export interface MemoOpenCandidatesOptions {
  readonly speakers: ReadonlyArray<MemoSpeakerRow>;
  readonly items: ReadonlyArray<OpenExternalItem>;
}

export const memoOpenCandidates = ({ speakers, items }: MemoOpenCandidatesOptions) => {
  const indexOf = HashMap.fromIterable(
    Array.map(memoExternalSpeakers(speakers), ({ index, personId }) => [personId, index] as const),
  );

  return pipe(
    items,
    Array.filterMap((item) =>
      Option.map(HashMap.get(indexOf, item.personId), (speakerIndex) => ({ item, speakerIndex })),
    ),
    Array.map(
      ({ item, speakerIndex }, position): MemoOpenCandidate => ({
        handle: `o${position + 1}`,
        speakerIndex,
        kind: item.target === "wait" ? "ask" : "promise",
        text: item.text,
        item,
      }),
    ),
  );
};

export interface MemoResolution {
  readonly target: OpenExternalItem["target"];
  readonly id: string;
  readonly segmentSeq: number;
}

export interface MemoResolutionsOptions {
  readonly resolved: ReadonlyArray<VoiceMemoResolved>;
  readonly candidates: ReadonlyArray<MemoOpenCandidate>;
  readonly lines: ReadonlyArray<Pick<MemoTranscriptLine, "seq" | "text">>;
}

export const memoResolutions = ({ resolved, candidates, lines }: MemoResolutionsOptions) => {
  const byHandle = HashMap.fromIterable(
    Array.map(candidates, (candidate) => [candidate.handle.toLowerCase(), candidate] as const),
  );
  const textAt = HashMap.fromIterable(Array.map(lines, ({ seq, text }) => [seq, text] as const));

  return pipe(
    resolved,
    Array.filterMap(({ item, segmentSeq }) =>
      pipe(
        Option.all({
          open: HashMap.get(byHandle, item.trim().toLowerCase()),
          text: HashMap.get(textAt, segmentSeq),
        }),
        Option.filter(
          ({ open, text }) => open.item.target !== "promise" || !recommitsWithoutDoing(text),
        ),
        Option.map(
          ({ open }): MemoResolution => ({
            target: open.item.target,
            id: open.item.id,
            segmentSeq,
          }),
        ),
      ),
    ),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
};
