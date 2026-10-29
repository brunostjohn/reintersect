import type {
  CanaryKey,
  CorpusMessage,
  Prng,
  Speaker,
  ThemeStage,
  UnitRole,
  UnitSize,
  UnitVoice,
} from "#evals/stories/corpus/types";
import { Array, Duration, Option, pipe } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { CHATTER, DM_REPLIES, MONTHS, REPLIES, WEEKDAYS } from "#evals/stories/corpus/chatter";

export const DAY_MS = Duration.toMillis(Duration.days(1));

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const SIZE_RANGES: Readonly<Record<UnitSize, readonly [number, number]>> = {
  tiny: [1, 2],
  small: [3, 4],
  medium: [5, 7],
  large: [9, 14],
};

const CHATTER_SHARE = 0.2;

const REPLY_SHARE = 0.3;

export interface FillOptions {
  readonly prng: Prng;
  readonly voice: UnitVoice;
  readonly speakers: Array.NonEmptyReadonlyArray<Speaker>;
  readonly atMs: number;
  readonly week: number;
}

const firstName = ({ name }: Speaker) => Option.getOrElse(Array.head(name.split(" ")), () => name);

const dateLabel = (atMs: number) => {
  const date = new Date(atMs);

  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
};

export const fillLine = (template: string, options: FillOptions) =>
  template
    .replaceAll("{artefact}", () => options.prng.pick(options.voice.artefacts))
    .replaceAll("{term}", () => options.prng.pick(options.voice.terms))
    .replaceAll("{person}", () => firstName(options.prng.pick(options.speakers)))
    .replaceAll("{date}", () => dateLabel(options.atMs + options.prng.int(2, 6) * DAY_MS))
    .replaceAll("{week}", String(options.week + 1));

export interface ComposeOptions extends FillOptions {
  readonly role: UnitRole;
  readonly stage: ThemeStage;
  readonly size: UnitSize;
  readonly unitId: string;
  readonly direct: boolean;
  readonly canary: Option.Option<CanaryKey>;
}

const messageCount = ({ prng, size, direct }: ComposeOptions) =>
  Math.max(direct ? 2 : 1, prng.int(...SIZE_RANGES[size]));

const themedLine = (options: ComposeOptions, index: number) => {
  const { prng, voice, stage, size, direct } = options;
  const roll = prng.float();
  const chatty = size === "medium" || size === "large";

  if (index === 0) return prng.pick(voice.stages[stage]);
  if (chatty && roll < CHATTER_SHARE) return prng.pick(CHATTER);
  if (roll < CHATTER_SHARE + REPLY_SHARE) return prng.pick(direct ? DM_REPLIES : REPLIES);

  return prng.pick(voice.stages[stage]);
};

const decoyLine = (options: ComposeOptions, index: number) => {
  const lines = options.voice.stages.early;
  const chatty = options.size === "large" && index > 0;

  return chatty && options.prng.chance(CHATTER_SHARE)
    ? options.prng.pick(CHATTER)
    : Array.unsafeGet(lines, index % lines.length);
};

const canaryLine = (canary: Option.Option<CanaryKey>) =>
  Option.map(canary, (key) => CANARY_SPECS[key].line);

const linesOf = (options: ComposeOptions) => {
  const count = messageCount(options);
  const lineOf = options.role === "theme" ? themedLine : decoyLine;
  const drafted = Array.makeBy(count, (index) => fillLine(lineOf(options, index), options));

  return Option.match(canaryLine(options.canary), {
    onNone: () => drafted,
    onSome: (line) =>
      pipe(Array.drop(drafted, 2), Array.prepend(line), Array.prepend(Array.headNonEmpty(drafted))),
  });
};

const speakerAt = (options: ComposeOptions, index: number) =>
  options.direct
    ? Array.unsafeGet(options.speakers, index % options.speakers.length)
    : options.prng.pick(options.speakers);

export const composeMessages = (options: ComposeOptions) => {
  const gapMinutes: readonly [number, number] = options.direct ? [1, 8] : [3, 95];
  const lines = linesOf(options);

  return pipe(
    Array.mapAccum(lines, options.atMs, (atMs, text, index) => {
      const message = {
        id: `${options.unitId}-m${index}`,
        authorId: speakerAt(options, index).id,
        atMs,
        text,
        memo: Option.none(),
      } satisfies CorpusMessage;

      return [atMs + options.prng.int(...gapMinutes) * MINUTE_MS, message] as const;
    }),
    ([, messages]) => messages,
  );
};
