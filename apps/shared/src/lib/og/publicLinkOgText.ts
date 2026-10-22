import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { PublicLinkOgTitle } from "./publicLinkTypes";
import type { OgTextMeasure } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, String } from "effect";
import { connectCircleLabel } from "$lib/connectOg";
import { graphemeCount } from "./ogTextMeasure";

export interface TitleStep {
  readonly size: number;
  readonly lines: number;
}

export interface TitleScale {
  readonly width: number;
  readonly weight: number;
  readonly tracking: number;
  readonly steps: Array.NonEmptyReadonlyArray<TitleStep>;
}

export interface OgTitleOptions {
  readonly scale: TitleScale;
  readonly measure: OgTextMeasure;
}

interface TitleWord {
  readonly ink: number;
  readonly advance: number;
}

interface NarrowestWidthOptions {
  readonly words: ReadonlyArray<TitleWord>;
  readonly lines: number;
  readonly narrow: number;
  readonly wide: number;
}

export const OG_TEXT_WIDTH = 1056;

const WORKSPACE_BESIDE_CIRCLE_LIMIT = 18;

const ELLIPSIS = "…";

const BALANCE_SLACK = 0.1;

const BALANCE_PRECISION = 1;

const SPACES = /\s+/gu;

const SPACED_DASH = / +([-–—])(?= )/gu;

const WORD = /[^ ]+ */gu;

const HYPHENATED = /[^-]+-+(?=\p{L})|.+$/gu;

const titleWords = (text: string) =>
  Array.flatMap(Array.fromIterable(text.matchAll(WORD)), ([word]) =>
    Array.map(Array.fromIterable(word.matchAll(HYPHENATED)), ([part]) => part),
  );

const lineCount = (words: ReadonlyArray<TitleWord>, width: number) =>
  Array.reduce(words, { lines: 1, used: 0 }, ({ lines, used }, { ink, advance }) =>
    used > 0 && used + ink > width
      ? { lines: lines + 1, used: advance }
      : { lines, used: used + advance },
  ).lines;

const narrowestWidth = ({ words, lines, narrow, wide }: NarrowestWidthOptions): number => {
  if (wide - narrow <= BALANCE_PRECISION) return wide;

  const middle = (narrow + wide) / 2;

  return lineCount(words, middle) > lines
    ? narrowestWidth({ words, lines, narrow: middle, wide })
    : narrowestWidth({ words, lines, narrow, wide: middle });
};

export const ogTitle = (raw: string, { scale, measure }: OgTitleOptions) => {
  const text = raw.trim().replace(SPACES, " ").replace(SPACED_DASH, "\u00a0$1");
  const words = titleWords(text);
  const { tracking, width } = scale;

  const sizedWords = (size: number) => {
    const span = (part: string) =>
      size * (measure(part, scale.weight) + tracking * graphemeCount(part));

    return Array.map(
      words,
      (word): TitleWord => ({ ink: span(word.trimEnd()), advance: span(word) }),
    );
  };

  const fitted = ({ size, lines }: TitleStep) => {
    const sized = sizedWords(size);
    const widest = Math.max(0, ...Array.map(sized, ({ ink }) => ink));
    const count = lineCount(sized, width);

    if (widest > width || count > lines) return Option.none();

    const balanced = narrowestWidth({ words: sized, lines: count, narrow: widest, wide: width });

    return Option.some<PublicLinkOgTitle>({
      text,
      size,
      lines,
      tracking,
      width: Math.min(width, Math.ceil(balanced + size * BALANCE_SLACK)),
    });
  };

  return Option.getOrElse(Array.findFirst(scale.steps, fitted), () => {
    const { size, lines } = Array.lastNonEmpty(scale.steps);

    return { text, size, lines, tracking, width } satisfies PublicLinkOgTitle;
  });
};

export const nonEmpty = (text: string | null) =>
  Option.getOrNull(
    Option.filter(Option.map(Option.fromNullable(text), String.trim), String.isNonEmpty),
  );

const workspaceBesideCircle = (name: string) => {
  const characters = Array.fromIterable(name);

  if (characters.length <= WORKSPACE_BESIDE_CIRCLE_LIMIT) return name;

  return `${Array.join(Array.take(characters, WORKSPACE_BESIDE_CIRCLE_LIMIT - 1), "").trimEnd()}${ELLIPSIS}`;
};

export const workspaceWithCircle = ({
  workspace,
  circle,
}: Pick<PublicLinkEncoded, "workspace" | "circle">) =>
  Option.match(Option.fromNullable(circle), {
    onNone: () => workspace.name,
    onSome: ({ name, emoji }) =>
      m.public_links_viewer_workspace_circle({
        workspace: workspaceBesideCircle(workspace.name),
        circle: connectCircleLabel({ circleName: name, circleEmoji: emoji }),
      }),
  });
