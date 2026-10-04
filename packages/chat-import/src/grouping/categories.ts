import type { ChannelFeatures } from "./types.ts";
import { Array, HashMap, HashSet, Option, pipe, Record } from "effect";

export const GENERIC_CATEGORY_NAMES = HashSet.make(
  "text channels",
  "text channel",
  "text",
  "text chat",
  "voice channels",
  "voice channel",
  "voice",
  "voice chat",
  "general",
  "general chat",
  "info",
  "information",
  "server info",
  "welcome",
  "start here",
  "getting started",
  "rules",
  "important",
  "community",
  "chat",
  "channels",
  "main",
  "lobby",
  "archive",
  "archived",
  "misc",
  "other",
  "announcements",
  "resources",
);

const NON_WORD = /[^\p{L}\p{N}]+/gu;

const categoryWords = (name: string) =>
  name.normalize("NFKC").toLowerCase().replace(NON_WORD, " ").trim();

export const meaningfulCategory = (name: string | null) =>
  pipe(
    Option.fromNullable(name),
    Option.map(categoryWords),
    Option.filter(
      (category) => category.length > 0 && !HashSet.has(GENERIC_CATEGORY_NAMES, category),
    ),
  );

export const categoriesByChannel = (features: ReadonlyArray<ChannelFeatures>) =>
  HashMap.fromIterable(
    Array.filterMap(features, (feature) =>
      Option.map(
        meaningfulCategory(feature.channel.categoryName),
        (category) => [feature.index, category] as const,
      ),
    ),
  );

export const sharedCategory = (
  members: ReadonlyArray<number>,
  categoryOf: HashMap.HashMap<number, string>,
) =>
  pipe(
    Array.filterMap(members, (member) => HashMap.get(categoryOf, member)),
    Array.groupBy((category) => category),
    Record.toEntries,
    Array.findFirst(([, hits]) => hits.length * 2 > members.length),
    Option.map(([category]) => category),
  );

export interface CategoryLinksOptions {
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly nodes: ReadonlyArray<number>;
  readonly k: number;
}

export const categoryLinks = ({ features, nodes, k }: CategoryLinksOptions) => {
  const isNode = HashSet.fromIterable(nodes);
  const categoryOf = HashMap.filter(categoriesByChannel(features), (_, index) =>
    HashSet.has(isNode, index),
  );
  const membersOf = pipe(
    Array.fromIterable(categoryOf),
    Array.groupBy(([, category]) => category),
    Record.map((entries) => Array.map(entries, ([member]) => member)),
  );

  const shared = (left: number, right: number) =>
    Option.exists(HashMap.get(categoryOf, left), (category) =>
      Option.contains(HashMap.get(categoryOf, right), category),
    );

  const mates = (node: number) =>
    pipe(
      HashMap.get(categoryOf, node),
      Option.flatMap((category) => Record.get(membersOf, category)),
      Option.filter((members) => members.length <= k + 1),
      Option.getOrElse(Array.empty<number>),
      Array.filter((member) => member !== node),
    );

  return { shared, mates };
};
