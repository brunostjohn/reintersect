import type { VoiceLineView, VoiceSpeakerView } from "$lib/components/circleChat/tray/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { storyMemoOutsideSpeaker, storyMemoTurns } from "./storyRunMemos";

const speaker = (overrides: Partial<VoiceSpeakerView>): VoiceSpeakerView => ({
  id: "speaker-bruno",
  number: 1,
  state: "named",
  personId: "person-bruno",
  memberId: "member-bruno",
  name: "Bruno St John",
  external: false,
  isSender: true,
  user: null,
  ...overrides,
});

const BRUNO = speaker({});

const SAM = speaker({
  id: "speaker-sam",
  number: 2,
  personId: "person-sam",
  memberId: null,
  name: "Sam Lee",
  external: true,
  isSender: false,
});

interface LineOptions {
  readonly seq: number;
  readonly who: VoiceSpeakerView | undefined;
  readonly text: string;
}

const lineOf = ({ seq, who, text }: LineOptions): VoiceLineView => ({
  seq,
  startMs: seq * 1000,
  text,
  speaker: who,
});

describe("storyMemoTurns", () => {
  it("folds a speaker's consecutive lines into one turn", () => {
    expect(
      storyMemoTurns([
        lineOf({ seq: 0, who: BRUNO, text: "Quick one on Acme." }),
        lineOf({ seq: 1, who: BRUNO, text: " Hold the floor at forty. " }),
        lineOf({ seq: 2, who: SAM, text: "I'll send the quote tonight." }),
        lineOf({ seq: 3, who: BRUNO, text: "Thanks." }),
      ]),
    ).toEqual([
      { key: 0, speaker: BRUNO, text: "Quick one on Acme. Hold the floor at forty." },
      { key: 2, speaker: SAM, text: "I'll send the quote tonight." },
      { key: 3, speaker: BRUNO, text: "Thanks." },
    ]);
  });

  it("keeps lines without a speaker together and has no turns for an empty memo", () => {
    expect(
      storyMemoTurns([
        lineOf({ seq: 0, who: undefined, text: "Hello." }),
        lineOf({ seq: 1, who: undefined, text: "Hi." }),
      ]),
    ).toEqual([{ key: 0, speaker: undefined, text: "Hello. Hi." }]);
    expect(storyMemoTurns([])).toEqual([]);
  });
});

describe("storyMemoOutsideSpeaker", () => {
  it("opens a person card only for a named or guessed outside voice", () => {
    expect(storyMemoOutsideSpeaker(SAM)).toEqual(Option.some("person-sam"));
    expect(storyMemoOutsideSpeaker({ ...SAM, state: "probable" })).toEqual(
      Option.some("person-sam"),
    );
    expect(storyMemoOutsideSpeaker({ ...SAM, state: "suggested" })).toEqual(Option.none());
    expect(storyMemoOutsideSpeaker(BRUNO)).toEqual(Option.none());
    expect(storyMemoOutsideSpeaker(undefined)).toEqual(Option.none());
  });
});
