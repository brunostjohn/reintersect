import Fuse from "fuse.js";

type MatchQuality = 0 | 1 | 2 | 3 | 4;

const MATCH_NONE = 0;
const MATCH_FUZZY = 1;
const MATCH_WORD_PREFIX = 2;
const MATCH_PREFIX = 3;
const MATCH_EXACT = 4;

const FUZZY_THRESHOLD = 0.3;
const FUZZY_MIN_QUERY_LENGTH = 4;

const PRIMARY_KEYS = new Set(["title", "path"]);

export interface MatchFields {
  readonly title: string;
  readonly path?: readonly string[];
  readonly aliases?: readonly string[];
}

export interface Match<Item> {
  readonly item: Item;
  readonly quality: MatchQuality;
  readonly rank: number;
  readonly distance: number;
}

interface MatchDocument {
  readonly title: string;
  readonly path: readonly string[];
  readonly aliases: readonly string[];
}

export const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();

const matchQuality = (text: string, query: string): MatchQuality => {
  const normalizedText = normalize(text);
  const normalizedQuery = normalize(query);

  if (normalizedQuery.length === 0 || normalizedText.length === 0) return MATCH_NONE;
  if (normalizedText === normalizedQuery) return MATCH_EXACT;
  if (normalizedText.startsWith(normalizedQuery)) return MATCH_PREFIX;

  const textWords = normalizedText.split(" ");
  const queryWords = normalizedQuery.split(" ");
  const wordPrefix = textWords.some((word) => queryWords.some((part) => word.startsWith(part)));

  return wordPrefix ? MATCH_WORD_PREFIX : MATCH_NONE;
};

const bestOf = (qualities: readonly MatchQuality[]) =>
  Math.max(MATCH_NONE, ...qualities) as MatchQuality;

const primaryQuality = (document: MatchDocument, query: string) =>
  bestOf([
    matchQuality(document.title, query),
    ...document.path.map((segment, index) => {
      const quality = matchQuality(segment, query);
      const isPageName = index === document.path.length - 1;

      return !isPageName && quality > MATCH_PREFIX ? MATCH_PREFIX : quality;
    }),
  ]);

const rankOf = (primary: MatchQuality, alias: MatchQuality) =>
  primary > MATCH_NONE ? MATCH_EXACT + primary : alias;

const documentOf = ({ title, path = [], aliases = [] }: MatchFields): MatchDocument => ({
  title: normalize(title),
  path: path.map(normalize),
  aliases: aliases.map(normalize),
});

export const createMatchIndex = <Item>(
  items: readonly Item[],
  fieldsOf: (item: Item) => MatchFields,
) => {
  const documents = items.map((item) => documentOf(fieldsOf(item)));
  const fuse = new Fuse(documents, {
    keys: [
      { name: "title", weight: 3 },
      { name: "path", weight: 2 },
      { name: "aliases", weight: 1 },
    ],
    ignoreLocation: true,
    includeScore: true,
    includeMatches: true,
    shouldSort: false,
    threshold: FUZZY_THRESHOLD,
    minMatchCharLength: 2,
  });

  const fuzzyHits = (query: string) =>
    new Map(
      query.length < FUZZY_MIN_QUERY_LENGTH
        ? []
        : fuse.search(query).map(({ refIndex, score = 1, matches = [] }) => [
            refIndex,
            {
              primary: matches.some(({ key }) => key !== undefined && PRIMARY_KEYS.has(key)),
              distance: score,
            },
          ]),
    );

  const search = (rawQuery: string) => {
    const query = normalize(rawQuery);

    if (query.length === 0) return [];

    const fuzzy = fuzzyHits(query);

    return documents.flatMap((document, index): Match<Item>[] => {
      const primary = primaryQuality(document, query);
      const alias = bestOf(document.aliases.map((candidate) => matchQuality(candidate, query)));
      const lexical = bestOf([primary, alias]);

      if (lexical > MATCH_NONE) {
        return [
          { item: items[index], quality: lexical, rank: rankOf(primary, alias), distance: 0 },
        ];
      }

      const hit = fuzzy.get(index);

      if (!hit) return [];

      return [
        {
          item: items[index],
          quality: MATCH_FUZZY,
          rank: hit.primary ? rankOf(MATCH_FUZZY, MATCH_NONE) : rankOf(MATCH_NONE, MATCH_FUZZY),
          distance: hit.distance,
        },
      ];
    });
  };

  return { search };
};
