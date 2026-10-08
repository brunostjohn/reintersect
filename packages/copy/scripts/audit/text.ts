const LETTER = /\p{L}/u;

export const PLACEHOLDER = "\u27e8\u27e9";

const CLASS_TOKEN = /^[a-z0-9\-:/[\].%#!@()]+$/;

const DATE_TOKEN =
  /^(?:Y{2,4}|y{2,4}|M{1,4}|Mo|D{1,4}|Do|do|d{1,4}|E{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|S{1,3}|A|a|Z{1,2}|zzz|LTS?|L{1,4}|l{1,4}|Q|[,.:/-])+$/;

const DATE_ANCHOR = /Y{2,4}|y{2,4}|M{2,4}|D{1,2}|d{1,2}|H{1,2}|h{1,2}|mm|LLL/;

const CSS_FUNCTION =
  /(^|[\s,(])(rgba?|hsla?|oklch|oklab|color-mix|calc|min|max|clamp|var|cubic-bezier|steps|linear-gradient|radial-gradient|conic-gradient|blur|brightness|saturate|drop-shadow|translate[XYZ]?|translate3d|scale[XYZ]?|rotate[XYZ]?|url)\(/;

const CSS_DECLARATION = /(^|[\s;{])-{0,2}[a-z][a-z-]*\s*:\s*[^;]+;/;

const MEDIA_QUERY = /\((min|max)-(width|height)\s*:|\(prefers-/;

const FONT_STACK = /,\s*(monospace|sans-serif|serif|system-ui|cursive|emoji)\s*;?$/;

const CODE_LINE = /[;{}]\s*\n/;

const SVG_PATH = /^(?=.*\d)[Mm][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]+$/;

const IDENTIFIER = /^([a-z][a-z0-9]*[A-Z][A-Za-z0-9]*|[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+)$/;

const FILTER_EXPRESSION = /^[A-Za-z_][\w.]*\s*(!=|=|<=|>=|<|>)\s/;

const RELATIVE_PATH = /(^|\s)~?\.{0,2}\/[\w.*-]+\//;

const IMAGE_FILE_NAME = /^[^\s/\\]+\.(?:png|jpe?g|gif|webp|avif)$/i;

export const isCode = (text: string) =>
  CSS_FUNCTION.test(text) ||
  CSS_DECLARATION.test(text) ||
  MEDIA_QUERY.test(text) ||
  FONT_STACK.test(text) ||
  CODE_LINE.test(text) ||
  SVG_PATH.test(text.trim()) ||
  IDENTIFIER.test(text.trim()) ||
  FILTER_EXPRESSION.test(text.trim()) ||
  RELATIVE_PATH.test(text) ||
  IMAGE_FILE_NAME.test(text.trim());

export const hasLetter = (text: string) => LETTER.test(text);

export const collapseWhitespace = (text: string) =>
  text.replace(/[ \t\n\r\f\v]+/g, " ").replace(/^ | $/g, "");

export const tokensOf = (text: string) => collapseWhitespace(text).split(" ").filter(Boolean);

const isUtilityToken = (token: string) =>
  /[-:[]/.test(token) && (token.includes("[") || !/\p{Lu}/u.test(token));

export const isClassLike = (text: string) => {
  const tokens = tokensOf(text);
  const marked = tokens.filter(isUtilityToken).length;

  if (tokens.length === 0) return false;

  return (
    marked * 2 >= tokens.length ||
    (tokens.every((token) => CLASS_TOKEN.test(token)) &&
      (tokens.length === 1 || tokens.some((token) => !/^\p{Ll}+$/u.test(token))))
  );
};

export const isUrlOrPath = (text: string) => {
  const trimmed = text.trim();

  return trimmed.startsWith("/") || trimmed.includes("://") || trimmed.startsWith("mailto:");
};

export const isDateFormat = (text: string) => {
  const tokens = tokensOf(text);

  return (
    tokens.length > 0 &&
    tokens.every((token) => DATE_TOKEN.test(token)) &&
    tokens.some((token) => DATE_ANCHOR.test(token))
  );
};

export const isTechnical = (text: string) =>
  isUrlOrPath(text) || isClassLike(text) || isDateFormat(text) || isCode(text);

export const isCopyCandidate = (text: string) => hasLetter(text) && !isTechnical(text);

export const isSentence = (text: string) => tokensOf(text).length >= 2 && isCopyCandidate(text);
