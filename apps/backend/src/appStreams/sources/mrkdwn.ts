import { Array, Match, Option, pipe, String } from "effect";

interface MrkdwnState {
  readonly text: string;
  readonly stashed: ReadonlyArray<string>;
}

const STASH_MARK = "";
const STASH_TOKEN = /(\d+)/g;
const CODE = /(```[\s\S]*?```|`[^`\n]+`)/;
const ANGLE_TOKEN = /(<[^<>\n]+>)/;
const SPECIAL_MENTIONS = ["here", "channel", "everyone"];

const stash = (pattern: RegExp, render: (match: string) => string) => (state: MrkdwnState) => {
  const parts = state.text.split(pattern);

  return {
    text: pipe(
      parts,
      Array.map((part, index) =>
        index % 2 === 1
          ? `${STASH_MARK}${state.stashed.length + (index - 1) / 2}${STASH_MARK}`
          : part,
      ),
      Array.join(""),
    ),
    stashed: [
      ...state.stashed,
      ...pipe(
        parts,
        Array.filter((_, index) => index % 2 === 1),
        Array.map(render),
      ),
    ],
  };
};

const restore = (state: MrkdwnState) =>
  state.text.replace(STASH_TOKEN, (_, index: string) => state.stashed[Number(index)] ?? "");

const renderCode = (code: string) => {
  if (!code.startsWith("```")) return code;

  const inner = code.slice(3, -3).replace(/^\n+|\n+$/g, "");

  return `\n\`\`\`\n${inner}\n\`\`\`\n`;
};

export const markdownLink = (label: string, url: string) =>
  `[${label.replace(/[[\]]/g, "\\$&")}](${url.replace(/\s/g, "%20").replace(/\)/g, "%29")})`;

const renderSpecial = (name: string, label: Option.Option<string>) =>
  Match.value(name).pipe(
    Match.when(
      (value) => SPECIAL_MENTIONS.includes(value),
      (value) => `@${value}`,
    ),
    Match.when(String.startsWith("subteam^"), (value) =>
      Option.getOrElse(label, () => `@${value.slice("subteam^".length)}`),
    ),
    Match.orElse(() => Option.getOrElse(label, () => "")),
  );

const renderAngleToken = (token: string) => {
  const inner = token.slice(1, -1);
  const separator = inner.indexOf("|");
  const target = separator === -1 ? inner : inner.slice(0, separator);
  const label = separator === -1 ? Option.none() : Option.some(inner.slice(separator + 1));

  return Match.value(target).pipe(
    Match.when(String.startsWith("@"), (user) =>
      Option.match(label, { onNone: () => user, onSome: (name) => `@${name}` }),
    ),
    Match.when(String.startsWith("#"), (channel) =>
      Option.match(label, { onNone: () => channel, onSome: (name) => `#${name}` }),
    ),
    Match.when(String.startsWith("!"), (special) => renderSpecial(special.slice(1), label)),
    Match.when(String.startsWith("mailto:"), (mailto) =>
      markdownLink(
        Option.getOrElse(label, () => mailto.slice("mailto:".length)),
        mailto,
      ),
    ),
    Match.orElse((url) =>
      markdownLink(
        Option.getOrElse(label, () => url),
        url,
      ),
    ),
  );
};

const wrapped = (delimiter: string, replacement: string) => (state: MrkdwnState) => {
  const escaped = delimiter.replace(/[*~]/g, "\\$&");
  const pattern = new RegExp(
    `(^|[^\\w${escaped}])${escaped}(?=\\S)([^${escaped}\\n]*?[^\\s${escaped}])${escaped}(?![\\w${escaped}])`,
    "g",
  );

  return { ...state, text: state.text.replace(pattern, `$1${replacement}$2${replacement}`) };
};

const bullets = (state: MrkdwnState) => ({
  ...state,
  text: state.text.replace(/^([ \t]*)[•◦▪][ \t]*/gm, "$1- "),
});

const unescaped = (text: string) =>
  text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

export const mrkdwnToMarkdown = (text: string) =>
  pipe(
    { text: text.replaceAll(STASH_MARK, ""), stashed: [] },
    stash(CODE, renderCode),
    stash(ANGLE_TOKEN, renderAngleToken),
    bullets,
    wrapped("*", "**"),
    wrapped("_", "*"),
    wrapped("~", "~~"),
    restore,
    unescaped,
    String.trim,
  );
