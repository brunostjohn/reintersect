import { Array, Option, pipe } from "effect";

interface ShellToken {
  readonly kind: "word" | "operator";
  readonly raw: string;
  readonly start: number;
  readonly end: number;
}

interface RedirectScan {
  readonly skip: number;
  readonly kept: ReadonlyArray<ShellToken>;
}

const TOKEN =
  /[ \t]*(?:(?<operator>\|\||\||&&|&|;|>>|>|<<|<|\(|\)|\n)|(?<word>(?:[^\s'"\\|&;<>()]|\\.|'[^']*'|"(?:[^"\\]|\\.)*")+))/gsuy;

const WORD_SEGMENT = /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)|([^'"\\]+)/gsu;

const EXPANDING_PLAIN = /[$`*?[\]{}]|^[~#]/u;

const EXPANDING_DOUBLE_QUOTED = /(?<!\\)[$`]/u;

const DOUBLE_QUOTED_ESCAPE = /\\([\\"$`])/gu;

const NO_REDIRECTS: RedirectScan = { skip: 0, kept: [] };

const tokensOf = (command: string) => {
  const tokens = Array.map([...command.matchAll(TOKEN)], (match): ShellToken => {
    const operator = match.groups?.operator;
    const raw = operator ?? match.groups?.word ?? "";
    const end = match.index + match[0].length;

    return {
      kind: operator === undefined ? "word" : "operator",
      raw,
      start: end - raw.length,
      end,
    };
  });
  const covered = tokens.at(-1)?.end ?? 0;

  return covered === command.trimEnd().length ? Option.some(tokens) : Option.none();
};

const unquotedSegment = ([, single, double, escaped, plain]: RegExpMatchArray) => {
  if (single !== undefined) return Option.some(single);
  if (escaped !== undefined) return Option.some(escaped);
  if (double !== undefined) {
    return EXPANDING_DOUBLE_QUOTED.test(double)
      ? Option.none()
      : Option.some(double.replace(DOUBLE_QUOTED_ESCAPE, "$1"));
  }

  return plain === undefined || EXPANDING_PLAIN.test(plain) ? Option.none() : Option.some(plain);
};

const unquotedWord = (raw: string) =>
  pipe(
    Option.all(Array.map([...raw.matchAll(WORD_SEGMENT)], unquotedSegment)),
    Option.map((segments) => segments.join("")),
  );

const isAdjacent = (left: ShellToken | undefined, right: ShellToken | undefined) =>
  left !== undefined && right !== undefined && left.end === right.start;

const stderrRedirectLength = (tokens: ReadonlyArray<ShellToken>, index: number) => {
  const [descriptor, arrow, target, extra] = tokens.slice(index, index + 4);

  if (!(descriptor?.kind === "word" && descriptor.raw === "2" && arrow?.raw === ">")) return 0;
  if (!(isAdjacent(descriptor, arrow) && isAdjacent(arrow, target))) return 0;
  if (target?.raw === "/dev/null") return 3;

  return target?.raw === "&" && extra?.raw === "1" && isAdjacent(target, extra) ? 4 : 0;
};

const withoutStderrRedirects = (tokens: ReadonlyArray<ShellToken>) =>
  Array.reduce(tokens, NO_REDIRECTS, ({ skip, kept }, token, index): RedirectScan => {
    if (skip > 0) return { skip: skip - 1, kept };

    const length = stderrRedirectLength(tokens, index);

    return length > 0 ? { skip: length - 1, kept } : { skip: 0, kept: [...kept, token] };
  }).kept;

const appendWord = (stages: ReadonlyArray<ReadonlyArray<string>>, word: string) => [
  ...stages.slice(0, -1),
  [...(stages.at(-1) ?? []), word],
];

const splitStages = (tokens: ReadonlyArray<ShellToken>) =>
  Array.reduce(tokens, Option.some<ReadonlyArray<ReadonlyArray<string>>>([[]]), (stages, token) =>
    Option.flatMap(stages, (built) => {
      if (token.kind === "operator") {
        return token.raw === "|" ? Option.some([...built, []]) : Option.none();
      }

      return Option.map(unquotedWord(token.raw), (word) => appendWord(built, word));
    }),
  );

export const shellPipeline = (command: string) =>
  pipe(
    tokensOf(command),
    Option.map(withoutStderrRedirects),
    Option.flatMap(splitStages),
    Option.filter((stages) => stages.every((stage) => stage.length > 0)),
  );
