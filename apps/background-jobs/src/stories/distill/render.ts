import type { StorySteerKind } from "@reintersect/effect/schema";
import type { GuidancePlace } from "./guidanceSets.ts";
import type { DistillLine, DistillSteer, HistoryEra } from "./types.ts";
import { STORY_GUIDANCE_MAX_CHARS, STORY_GUIDANCE_MAX_LINES } from "@reintersect/zero/mutations";
import { Array, DateTime, Number, Option } from "effect";

const STEER_TEXT_MAX_CHARS = 400;

const NO_LINES = "No lines yet.";

const STEER_ACTIONS = {
  edit: "edited the story",
  highlight: "asked to rewrite a passage",
  prompt: "asked Reintersect to write",
  sourceAdded: "added a source",
  sourceRemoved: "removed a source",
  merge: "merged stories",
  split: "split the story",
  rename: "renamed the story",
  dismiss: "dismissed the story",
  restore: "restored the story",
  statusSet: "set the status",
  guidanceEdit: "edited the guidance",
  gateChanged: "changed who can see a part",
} satisfies Record<StorySteerKind, string>;

const day = (at: DateTime.Utc) =>
  DateTime.formatUtc(at, { locale: "en-GB", day: "numeric", month: "short", year: "numeric" });

const clipped = (text: string) =>
  text.length > STEER_TEXT_MAX_CHARS
    ? `${text.slice(0, STEER_TEXT_MAX_CHARS - 1).trimEnd()}…`
    : text;

const placeAttr = (place: Option.Option<string>) =>
  Option.match(place, { onNone: () => "", onSome: (key) => ` place="${key}"` });

const lineTag = (
  { key, kind, byPerson, assertedAt, text }: DistillLine,
  place: Option.Option<string>,
) => {
  const asOf = Option.match(assertedAt, {
    onNone: () => "",
    onSome: (at) => ` as_of="${day(at)}"`,
  });

  return `<line key="${key}"${placeAttr(place)} kind="${kind}" by="${byPerson ? "person" : "agent"}"${asOf}>${text}</line>`;
};

const steerTag = (
  { key, kind, name, region, instruction, before, after, at }: DistillSteer,
  place: Option.Option<string>,
) => {
  const where = Option.match(region, {
    onNone: () => "",
    onSome: (regionName) => ` region="${regionName}"`,
  });
  const parts = Array.getSomes([
    Option.map(instruction, (text) => `<instruction>${clipped(text)}</instruction>`),
    Option.map(before, (text) => `<before>${clipped(text)}</before>`),
    Option.map(after, (text) => `<after>${clipped(text)}</after>`),
  ]);

  return Array.join(
    [
      `<steer key="${key}"${placeAttr(place)} by="${name}" on="${day(at)}" did="${STEER_ACTIONS[kind]}"${where}>`,
      ...parts,
      "</steer>",
    ],
    "\n",
  );
};

export interface GuidanceUserOptions {
  readonly title: string;
  readonly lines: ReadonlyArray<DistillLine>;
  readonly steers: ReadonlyArray<DistillSteer>;
}

const roomOf = (lines: ReadonlyArray<DistillLine>) => {
  const chars = Number.sumAll(Array.map(lines, ({ text }) => text.length));
  const byPeople = Array.filter(lines, ({ byPerson }) => byPerson).length;

  return `${lines.length} of ${STORY_GUIDANCE_MAX_LINES} lines and ${chars} of ${STORY_GUIDANCE_MAX_CHARS} characters are in use, and people wrote ${byPeople} of those lines.`;
};

interface GuidanceBodyOptions {
  readonly title: string;
  readonly room: ReadonlyArray<string>;
  readonly lines: ReadonlyArray<string>;
  readonly steers: ReadonlyArray<string>;
}

const guidanceBody = ({ title, room, lines, steers }: GuidanceBodyOptions) =>
  Array.join(
    [
      "<story>",
      `Title: ${title}`,
      ...room,
      "</story>",
      "",
      "<guidance>",
      Array.isNonEmptyReadonlyArray(lines) ? Array.join(lines, "\n") : NO_LINES,
      "</guidance>",
      "",
      "<steers>",
      Array.join(steers, "\n"),
      "</steers>",
    ],
    "\n",
  );

export const guidanceUser = ({ title, lines, steers }: GuidanceUserOptions) =>
  guidanceBody({
    title,
    room: [`Room: ${roomOf(lines)}`],
    lines: Array.map(lines, (line) => lineTag(line, Option.none())),
    steers: Array.map(steers, (steer) => steerTag(steer, Option.none())),
  });

export interface GuidancePlacesUserOptions {
  readonly title: string;
  readonly places: Array.NonEmptyReadonlyArray<GuidancePlace>;
}

export const guidancePlacesUser = ({ title, places }: GuidancePlacesUserOptions) =>
  Array.match(Array.drop(places, 1), {
    onEmpty: () => {
      const [place] = places;

      return guidanceUser({ title, lines: place.lines, steers: place.steers });
    },
    onNonEmpty: () =>
      guidanceBody({
        title,
        room: Array.map(places, ({ key, lines }) => `Room in ${key}: ${roomOf(lines)}`),
        lines: Array.flatMap(places, ({ key, lines }) =>
          Array.map(lines, (line) => lineTag(line, Option.some(key))),
        ),
        steers: Array.flatMap(places, ({ key, steers }) =>
          Array.map(steers, (steer) => steerTag(steer, Option.some(key))),
        ),
      }),
  });

const eraTag = ({ key, label, entries, cites }: HistoryEra) =>
  Array.join(
    [
      `<era key="${key}" period="${label}" cites="${Array.join(cites, ", ")}">`,
      ...Array.map(entries, (entry) => {
        const live = Array.filter(entry.cites, (cite) => Array.contains(cites, cite));

        return `<entry>${entry.text} [${Array.join(live, ", ")}]</entry>`;
      }),
      "</era>",
    ],
    "\n",
  );

export interface ErasUserOptions {
  readonly title: string;
  readonly eras: ReadonlyArray<HistoryEra>;
}

export const erasUser = ({ title, eras }: ErasUserOptions) =>
  Array.join(
    ["<story>", `Title: ${title}`, "</story>", "", "<eras>", ...Array.map(eras, eraTag), "</eras>"],
    "\n",
  );
