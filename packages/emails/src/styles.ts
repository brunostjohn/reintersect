import { emailFontUrl } from "#assets";
import { EMAIL_DARK, EMAIL_FONT_WEIGHTS, EMAIL_SIGNAL } from "#theme";

export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

const MOBILE_QUERY = "only screen and (max-width: 600px)";

const NARROW_QUERY = "only screen and (max-width: 374px)";

const MOBILE_GUTTER = 20;

type OutlookAttribute = "data-ogsc" | "data-ogsb";

const RECOLOURED_TEXT: readonly OutlookAttribute[] = ["data-ogsc"];

const RECOLOURED_SURFACE: readonly OutlookAttribute[] = ["data-ogsb"];

const RECOLOURED_ANYWHERE: readonly OutlookAttribute[] = ["data-ogsc", "data-ogsb"];

interface DarkRule {
  readonly selector: string;
  readonly declarations: string;
  readonly outlookAttributes: readonly OutlookAttribute[];
}

const DARK_RULES: readonly DarkRule[] = [
  {
    selector: ".em-bg",
    declarations: `background-color: ${EMAIL_DARK.background} !important;`,
    outlookAttributes: RECOLOURED_SURFACE,
  },
  {
    selector: ".em-ink",
    declarations: `color: ${EMAIL_DARK.ink} !important;`,
    outlookAttributes: RECOLOURED_TEXT,
  },
  {
    selector: ".em-soft",
    declarations: `color: ${EMAIL_DARK.soft} !important;`,
    outlookAttributes: RECOLOURED_TEXT,
  },
  {
    selector: ".em-muted",
    declarations: `color: ${EMAIL_DARK.muted} !important;`,
    outlookAttributes: RECOLOURED_TEXT,
  },
  {
    selector: ".em-hair",
    declarations: `border-color: ${EMAIL_DARK.hairline} !important;`,
    outlookAttributes: RECOLOURED_ANYWHERE,
  },
  {
    selector: ".em-rule",
    declarations: `border-color: ${EMAIL_DARK.underline} !important;`,
    outlookAttributes: RECOLOURED_ANYWHERE,
  },
  {
    selector: ".em-link",
    declarations: `color: ${EMAIL_DARK.ink} !important; text-decoration-color: ${EMAIL_DARK.underline} !important;`,
    outlookAttributes: RECOLOURED_TEXT,
  },
  {
    selector: ".em-link-muted",
    declarations: `color: ${EMAIL_DARK.muted} !important; text-decoration-color: ${EMAIL_DARK.underline} !important;`,
    outlookAttributes: RECOLOURED_TEXT,
  },
  {
    selector: ".em-button",
    declarations: `background-color: ${EMAIL_SIGNAL.rest} !important; color: ${EMAIL_SIGNAL.text} !important;`,
    outlookAttributes: RECOLOURED_ANYWHERE,
  },
  {
    selector: ".em-light-img",
    declarations: "display: none !important;",
    outlookAttributes: RECOLOURED_ANYWHERE,
  },
  {
    selector: ".em-dark-img",
    declarations:
      "display: block !important; max-height: none !important; overflow: visible !important;",
    outlookAttributes: RECOLOURED_ANYWHERE,
  },
];

const COLOR_SCHEME_SHEET =
  ":root { color-scheme: light dark; supported-color-schemes: light dark; }";

const BASE_SHEET = [
  "body { margin: 0 !important; padding: 0 !important; width: 100% !important; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }",
  "table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }",
  "img { border: 0; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }",
  `.em-button:hover { background-color: ${EMAIL_SIGNAL.hover} !important; }`,
  ".em-link:hover, .em-link-muted:hover { text-decoration-color: currentColor !important; }",
].join("\n");

const APPLE_DATA_DETECTOR_SHEET =
  "a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }";

const MOBILE_SHEET = [
  `@media ${MOBILE_QUERY} {`,
  `.em-gutter { padding-left: ${MOBILE_GUTTER}px !important; padding-right: ${MOBILE_GUTTER}px !important; }`,
  ".em-display { font-size: 26px !important; line-height: 32px !important; }",
  ".em-code { font-size: 28px !important; line-height: 36px !important; }",
  "}",
  `@media ${NARROW_QUERY} {`,
  ".em-action { display: block !important; width: 100% !important; }",
  ".em-action-secondary { padding-left: 0 !important; padding-top: 14px !important; }",
  "}",
].join("\n");

const DARK_SHEET = [
  `@media ${DARK_SCHEME_QUERY} {`,
  ...DARK_RULES.map(({ selector, declarations }) => `${selector} { ${declarations} }`),
  "}",
].join("\n");

const OUTLOOK_DARK_SHEET = DARK_RULES.flatMap(({ selector, declarations, outlookAttributes }) =>
  outlookAttributes.map(
    (attribute) => `[${attribute}] ${selector}, [${attribute}]${selector} { ${declarations} }`,
  ),
).join("\n");

export const EMAIL_STYLE_SHEETS = [
  COLOR_SCHEME_SHEET,
  BASE_SHEET,
  APPLE_DATA_DETECTOR_SHEET,
  MOBILE_SHEET,
  DARK_SHEET,
  OUTLOOK_DARK_SHEET,
] as const;

export const emailFontSheet = (assetOrigin: string) =>
  EMAIL_FONT_WEIGHTS.map(
    (weight) =>
      `@font-face { font-family: Geist; font-style: normal; font-weight: ${weight}; font-display: swap; mso-font-alt: Arial; src: url(${emailFontUrl(assetOrigin, weight)}); }`,
  ).join("\n");
