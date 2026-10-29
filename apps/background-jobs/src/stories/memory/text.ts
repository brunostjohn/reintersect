import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { SteerFactTextOptions, StoryMemorySteer } from "./types.ts";
import { TextAnchorSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { mirrorMemoryText } from "#memory/mirrorText";
import { editChangesMeaning } from "#stories/edits/text";

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const FACTLESS_REGIONS: ReadonlyArray<string> = ["title", "live"];

interface ChangedSentencesOptions {
  readonly text: string;
  readonly anchor: Option.Option<TextAnchor>;
}

const changedSentences = ({ text, anchor }: ChangedSentencesOptions) =>
  pipe(
    anchor,
    Option.filter(({ exact, start }) => text.slice(start, start + exact.length) === exact),
    Option.map(({ exact, start }) =>
      pipe(
        Array.fromIterable(SENTENCES.segment(text)),
        Array.filter(
          ({ index, segment }) => index < start + exact.length && index + segment.length > start,
        ),
        Array.map(({ segment }) => segment),
        Array.join(""),
        String.trim,
      ),
    ),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => text),
  );

const presentText = (text: string | null) =>
  Option.filter(Option.fromNullable(text), (value) => String.isNonEmpty(value.trim()));

const holdsFacts = (region: string | null) => !Array.contains(FACTLESS_REGIONS, region ?? "");

const editFactBody = ({ afterText, anchor, beforeText, region }: StoryMemorySteer) =>
  pipe(
    Option.fromNullable(afterText),
    Option.filter(() => holdsFacts(region)),
    Option.filter(() =>
      editChangesMeaning({
        before: Option.fromNullable(beforeText),
        after: Option.fromNullable(afterText),
      }),
    ),
    Option.map((text) =>
      changedSentences({ text, anchor: Schema.decodeUnknownOption(TextAnchorSchema)(anchor) }),
    ),
  );

export const editEmptiesBlock = ({ kind, afterText, region }: StoryMemorySteer) =>
  kind === "edit" && holdsFacts(region) && Option.isNone(presentText(afterText));

const instructionBody = ({ instruction }: StoryMemorySteer) => presentText(instruction);

const withStoryTitle = (title: string, body: string) =>
  String.isNonEmpty(title.trim()) ? `${title.trim()}: ${body}` : body;

const steerBody = (steer: StoryMemorySteer) =>
  Match.value(steer.kind).pipe(
    Match.when("edit", () => editFactBody(steer)),
    Match.whenOr("highlight", "prompt", () => instructionBody(steer)),
    Match.orElse(() => Option.none<string>()),
  );

export const steerFactText = ({ steer, title, given }: SteerFactTextOptions) =>
  pipe(
    Option.match(given, { onNone: () => steerBody(steer), onSome: presentText }),
    Option.map((body) => mirrorMemoryText(withStoryTitle(title, body))),
    Option.filter(String.isNonEmpty),
  );
