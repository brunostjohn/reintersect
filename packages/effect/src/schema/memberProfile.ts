import { Array, Match, Option, pipe, Schema, String } from "effect";

export const MEMBER_BIO_MAX = 190;
export const MEMBER_PROFILE_LINKS_MAX = 5;
export const MEMBER_PROFILE_LINK_MAX_LENGTH = 512;
export const MEMBER_PHONE_MAX_LENGTH = 32;
export const MEMBER_PHONE_MIN_DIGITS = 6;
export const MEMBER_PHONE_MAX_DIGITS = 15;
export const MEMBER_CONTACT_EMAIL_MAX_LENGTH = 254;
export const MEMBER_BANNER_ASPECT = 5 / 2;

export const PROFILE_LINK_KINDS = ["github", "linkedin", "x", "website"] as const;
export const ProfileLinkKindSchema = Schema.Literal(...PROFILE_LINK_KINDS);
export type ProfileLinkKind = typeof ProfileLinkKindSchema.Type;

export const MEMBER_PROFILE_FIELDS = [
  "banner",
  "bio",
  "links",
  "phone",
  "email",
  "share_email",
] as const;
export const MemberProfileFieldSchema = Schema.Literal(...MEMBER_PROFILE_FIELDS);
export type MemberProfileField = typeof MemberProfileFieldSchema.Type;

const HOST_KINDS: ReadonlyArray<readonly [ReadonlyArray<string>, ProfileLinkKind]> = [
  [["github.com"], "github"],
  [["linkedin.com"], "linkedin"],
  [["x.com", "twitter.com"], "x"],
];

const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/u;
const PHONE_CHARACTERS = /^\+?[\d\s().-]+$/u;
const SCHEME_PATTERN = /^[a-z][a-z\d+.-]*:/iu;
const ACCENT_PATTERN = /^#[\da-f]{6}$/u;

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

const isWebUrl = (url: URL) =>
  (url.protocol === "https:" || url.protocol === "http:") &&
  url.hostname.includes(".") &&
  url.username === "" &&
  url.password === "";

export const parseProfileLink = (value: string) => pipe(parseUrl(value), Option.filter(isWebUrl));

export const normalizeProfileLink = (input: string) =>
  pipe(
    Option.some(input.trim()),
    Option.filter(String.isNonEmpty),
    Option.map((value) => (SCHEME_PATTERN.test(value) ? value : `https://${value}`)),
    Option.flatMap(parseProfileLink),
    Option.map((url) => url.toString()),
    Option.filter((url) => url.length <= MEMBER_PROFILE_LINK_MAX_LENGTH),
  );

const bareHost = (url: URL) => url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./u, "");

const hostMatches = (host: string, domains: ReadonlyArray<string>) =>
  Array.some(domains, (domain) => host === domain || host.endsWith(`.${domain}`));

const kindOfUrl = (url: URL) =>
  pipe(
    HOST_KINDS,
    Array.findFirst(([domains]) => hostMatches(bareHost(url), domains)),
    Option.map(([, kind]) => kind),
    Option.getOrElse((): ProfileLinkKind => "website"),
  );

export const detectProfileLinkKind = (link: string) =>
  pipe(
    parseProfileLink(link),
    Option.map(kindOfUrl),
    Option.getOrElse((): ProfileLinkKind => "website"),
  );

const pathSegments = (url: URL) => Array.filter(url.pathname.split("/"), String.isNonEmpty);

const websiteLabel = (url: URL) =>
  `${bareHost(url)}${url.pathname === "/" ? "" : url.pathname.replace(/\/+$/u, "")}`;

const labelOfUrl = (url: URL) =>
  Match.value(kindOfUrl(url)).pipe(
    Match.when("github", () =>
      pipe(pathSegments(url), Array.take(2), Array.join("/"), (path) => path || bareHost(url)),
    ),
    Match.when("linkedin", () =>
      pipe(
        Array.get(pathSegments(url), 1),
        Option.getOrElse(() => bareHost(url)),
      ),
    ),
    Match.when("x", () =>
      pipe(
        Array.head(pathSegments(url)),
        Option.map((handle) => `@${handle}`),
        Option.getOrElse(() => bareHost(url)),
      ),
    ),
    Match.orElse(() => websiteLabel(url)),
  );

export const profileLinkLabel = (link: string) =>
  pipe(
    parseProfileLink(link),
    Option.map(labelOfUrl),
    Option.getOrElse(() => link),
  );

const digitsOf = (value: string) => value.replace(/\D/gu, "");

export const isLikelyPhone = (value: string) =>
  value.length <= MEMBER_PHONE_MAX_LENGTH &&
  PHONE_CHARACTERS.test(value) &&
  digitsOf(value).length >= MEMBER_PHONE_MIN_DIGITS &&
  digitsOf(value).length <= MEMBER_PHONE_MAX_DIGITS;

export const phoneHref = (phone: string) =>
  `tel:${phone.trim().startsWith("+") ? "+" : ""}${digitsOf(phone)}`;

export const isLikelyEmail = (value: string) =>
  value.length <= MEMBER_CONTACT_EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(value);

export const normalizeBio = (value: string) =>
  pipe(
    value
      .replace(/\r\n?/gu, "\n")
      .replace(/\n{3,}/gu, "\n\n")
      .trim(),
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrNull,
  );

export const MemberBioSchema = Schema.String.pipe(Schema.maxLength(MEMBER_BIO_MAX));

export const ProfileLinkUrlSchema = Schema.String.pipe(
  Schema.maxLength(MEMBER_PROFILE_LINK_MAX_LENGTH),
  Schema.filter((value) => Option.isSome(parseProfileLink(value)), {
    message: () => "A link must be an http or https address.",
  }),
);

export const ProfileLinksSchema = Schema.Array(ProfileLinkUrlSchema).pipe(
  Schema.maxItems(MEMBER_PROFILE_LINKS_MAX),
);

export const MemberPhoneSchema = Schema.String.pipe(
  Schema.filter(isLikelyPhone, { message: () => "Enter a phone number." }),
);

export const MemberContactEmailSchema = Schema.String.pipe(
  Schema.filter(isLikelyEmail, { message: () => "Enter an email address." }),
);

export const MemberBannerAccentSchema = Schema.String.pipe(
  Schema.pattern(ACCENT_PATTERN, { message: () => "An accent must be a #rrggbb colour." }),
);
