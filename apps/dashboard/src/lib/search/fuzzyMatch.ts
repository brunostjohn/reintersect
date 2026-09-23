import type { MatchQuality } from "./textMatch";
import Fuse from "fuse.js";
import {
  MATCH_EXACT,
  MATCH_FUZZY,
  MATCH_NONE,
  MATCH_PREFIX,
  matchQuality,
  normalize,
} from "./textMatch";

export const FUZZY_THRESHOLD = 0.3;
export const FUZZY_MIN_QUERY_LENGTH = 4;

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

export interface MatchIndex<Item> {
  readonly search: (query: string) => Match<Item>[];
}

interface MatchDocument {
  readonly title: string;
  readonly path: readonly string[];
  readonly aliases: readonly string[];
}

const PRIMARY_KEYS = new Set(["title", "path"]);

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

export const rankOf = (primary: MatchQuality, alias: MatchQuality) =>
  primary > MATCH_NONE ? MATCH_EXACT + primary : alias;

const documentOf = ({ title, path = [], aliases = [] }: MatchFields): MatchDocument => ({
  title: normalize(title),
  path: path.map(normalize),
  aliases: aliases.map(normalize),
});

export const compareMatches = <Item>(a: Match<Item>, b: Match<Item>) =>
  b.rank - a.rank || a.distance - b.distance;

export const createMatchIndex = <Item>(
  items: readonly Item[],
  fieldsOf: (item: Item) => MatchFields,
): MatchIndex<Item> => {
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

  return {
    search: (rawQuery) => {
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
    },
  };
};
