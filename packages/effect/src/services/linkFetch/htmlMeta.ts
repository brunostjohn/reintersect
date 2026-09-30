import type { LinkHtmlMeta, LinkIconCandidate, LinkIconRel } from "#services/linkFetch/types";
import { Array, Option, pipe } from "effect";
import { Parser } from "htmlparser2";
import { LINK_URL_PROTOCOLS } from "#links/schema";

export const LINK_META_TITLE_MAX_LENGTH = 512;
export const LINK_META_SITE_NAME_MAX_LENGTH = 512;
export const LINK_META_DESCRIPTION_MAX_LENGTH = 1024;
export const LINK_META_URL_MAX_LENGTH = 2048;
export const LINK_META_LANG_MAX_LENGTH = 64;
export const LINK_META_OG_TYPE_MAX_LENGTH = 64;
export const LINK_META_AUTHOR_MAX_LENGTH = 256;
export const LINK_META_ICON_ATTRIBUTE_MAX_LENGTH = 128;
export const LINK_META_ICON_CANDIDATES_MAX = 16;

const TITLE_KEYS: ReadonlyArray<string> = ["og:title", "twitter:title"];
const DESCRIPTION_KEYS: ReadonlyArray<string> = [
  "og:description",
  "twitter:description",
  "description",
];
const SITE_NAME_KEYS: ReadonlyArray<string> = ["og:site_name"];
const IMAGE_KEYS: ReadonlyArray<string> = [
  "og:image",
  "og:image:secure_url",
  "twitter:image",
  "twitter:image:src",
];
const VIDEO_KEYS: ReadonlyArray<string> = ["og:video:secure_url", "og:video", "og:video:url"];
const OG_TYPE_KEYS: ReadonlyArray<string> = ["og:type"];
const PUBLISHED_KEYS: ReadonlyArray<string> = [
  "article:published_time",
  "og:published_time",
  "date",
];
const MODIFIED_KEYS: ReadonlyArray<string> = ["article:modified_time"];
const ICON_RELS: ReadonlyArray<LinkIconRel> = ["icon", "shortcut icon", "apple-touch-icon"];
const CANONICAL_REL = "canonical";

const collapse = (value: string) =>
  pipe(
    value.replace(/\s+/g, " ").trim(),
    Option.liftPredicate((text: string) => text.length > 0),
  );

const capped = (limit: number) => (value: string) =>
  collapse(value).pipe(Option.map((text) => text.slice(0, limit)));

const pickText = (candidates: ReadonlyArray<string | undefined>, limit: number) =>
  Array.findFirst(candidates, (candidate) =>
    Option.fromNullable(candidate).pipe(Option.flatMap(capped(limit))),
  );

const toUrl = (base: string) => Option.liftThrowable((raw: string) => new URL(raw, base));

const resolveUrl = (finalUrl: string, protocols: ReadonlyArray<string>) => (value: string) =>
  collapse(value).pipe(
    Option.flatMap(toUrl(finalUrl)),
    Option.filter((resolved) => protocols.includes(resolved.protocol)),
    Option.map((resolved) => resolved.toString()),
    Option.filter((resolved) => resolved.length <= LINK_META_URL_MAX_LENGTH),
  );

const pickDate = (candidates: ReadonlyArray<string | undefined>) =>
  Array.findFirst(candidates, (candidate) =>
    Option.fromNullable(candidate).pipe(
      Option.flatMap(collapse),
      Option.map((value) => new Date(value)),
      Option.filter((date) => !Number.isNaN(date.getTime())),
      Option.map((date) => date.toISOString()),
    ),
  );

const isAbsoluteUrl = (value: string) =>
  Option.isSome(Option.liftThrowable((raw: string) => new URL(raw))(value));

interface HtmlLinkTag {
  readonly rel: string;
  readonly href: string;
  readonly sizes?: string;
  readonly type?: string;
}

const linkTagOf = (attribs: Readonly<Record<string, string>>) =>
  Option.all({
    rel: Option.fromNullable(attribs.rel),
    href: Option.fromNullable(attribs.href),
  }).pipe(
    Option.map(
      ({ href, rel }): HtmlLinkTag => ({
        rel: rel.replace(/\s+/g, " ").trim().toLowerCase(),
        href,
        sizes: attribs.sizes,
        type: attribs.type,
      }),
    ),
  );

const metaEntryOf = (attribs: Readonly<Record<string, string>>) =>
  [(attribs.property ?? attribs.name ?? "").toLowerCase(), attribs.content ?? ""] as const;

interface HtmlMetaState {
  headClosed: boolean;
  inTitle: boolean;
  lang: string | undefined;
  titleText: string;
}

const collectHtmlMeta = (html: string) => {
  const values = new Map<string, string>();
  const links: HtmlLinkTag[] = [];
  const state: HtmlMetaState = {
    headClosed: false,
    inTitle: false,
    lang: undefined,
    titleText: "",
  };

  const parser = new Parser({
    onopentag: (name, attribs) => {
      if (state.headClosed) return;
      if (name === "html") state.lang = attribs.lang ?? state.lang;
      if (name === "title") state.inTitle = true;

      if (name === "link") links.push(...Option.toArray(linkTagOf(attribs)));
      if (name !== "meta") return;

      const [key, content] = metaEntryOf(attribs);

      if (key !== "" && content !== "" && !values.has(key)) values.set(key, content);
    },
    ontext: (text) => {
      if (state.inTitle && !state.headClosed) state.titleText += text;
    },
    onclosetag: (name) => {
      if (name === "title") state.inTitle = false;
      if (name === "head") state.headClosed = true;
    },
  });

  parser.write(html);
  parser.end();

  return { links, state, values };
};

const iconCandidatesOf = (links: ReadonlyArray<HtmlLinkTag>, finalUrl: string) =>
  pipe(
    Array.filterMap(links, (link) =>
      Option.all({
        rel: Array.findFirst(ICON_RELS, (rel) => rel === link.rel),
        href: resolveUrl(finalUrl, LINK_URL_PROTOCOLS)(link.href),
      }).pipe(
        Option.map(
          ({ href, rel }): LinkIconCandidate => ({
            href,
            rel,
            sizes: Option.getOrUndefined(
              pickText([link.sizes], LINK_META_ICON_ATTRIBUTE_MAX_LENGTH),
            ),
            type: Option.getOrUndefined(pickText([link.type], LINK_META_ICON_ATTRIBUTE_MAX_LENGTH)),
          }),
        ),
      ),
    ),
    Array.dedupeWith((left, right) => left.href === right.href && left.rel === right.rel),
    Array.take(LINK_META_ICON_CANDIDATES_MAX),
  );

export const parseHtmlMeta = (html: string, finalUrl: string) => {
  const { links, state, values } = collectHtmlMeta(html);

  const named = (keys: ReadonlyArray<string>) => Array.map(keys, (key) => values.get(key));
  const secureUrl = (keys: ReadonlyArray<string>) =>
    Array.findFirst(keys, (key) =>
      Option.fromNullable(values.get(key)).pipe(Option.flatMap(resolveUrl(finalUrl, ["https:"]))),
    );
  const canonicalUrl = Array.findFirst(links, (link) =>
    link.rel.split(" ").includes(CANONICAL_REL)
      ? resolveUrl(finalUrl, LINK_URL_PROTOCOLS)(link.href)
      : Option.none<string>(),
  );
  const articleAuthor = Option.fromNullable(values.get("article:author")).pipe(
    Option.filter((value) => !isAbsoluteUrl(value.trim())),
    Option.getOrUndefined,
  );

  return {
    title: Option.getOrUndefined(
      pickText([...named(TITLE_KEYS), state.titleText], LINK_META_TITLE_MAX_LENGTH),
    ),
    description: Option.getOrUndefined(
      pickText(named(DESCRIPTION_KEYS), LINK_META_DESCRIPTION_MAX_LENGTH),
    ),
    siteName: Option.getOrUndefined(
      pickText(named(SITE_NAME_KEYS), LINK_META_SITE_NAME_MAX_LENGTH),
    ),
    imageUrl: Option.getOrUndefined(secureUrl(IMAGE_KEYS)),
    video: Option.getOrNull(secureUrl(VIDEO_KEYS)),
    lang: Option.getOrUndefined(pickText([state.lang], LINK_META_LANG_MAX_LENGTH)),
    canonicalUrl: Option.getOrUndefined(canonicalUrl),
    ogType: Option.getOrUndefined(pickText(named(OG_TYPE_KEYS), LINK_META_OG_TYPE_MAX_LENGTH)),
    publishedAt: Option.getOrUndefined(pickDate(named(PUBLISHED_KEYS))),
    modifiedAt: Option.getOrUndefined(pickDate(named(MODIFIED_KEYS))),
    author: Option.getOrUndefined(
      pickText([values.get("author"), articleAuthor], LINK_META_AUTHOR_MAX_LENGTH),
    ),
    iconCandidates: iconCandidatesOf(links, finalUrl),
  } satisfies LinkHtmlMeta;
};
