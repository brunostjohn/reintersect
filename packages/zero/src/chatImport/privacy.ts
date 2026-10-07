import { Array, HashSet, Order, pipe } from "effect";

export const PRIVATE_THREAD_KIND = "privateThread";

export const isPrivateThreadKind = (kind: string) => kind === PRIVATE_THREAD_KIND;

export type ImportedCircleVisibility = "public" | "private";

export interface ImportedCircleSource {
  readonly id: string;
  readonly isPrivate: boolean;
  readonly memberSourceIds: ReadonlyArray<string>;
}

export interface ImportedCircleSourcesOptions {
  readonly widenedChannelIds: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<ImportedCircleSource>;
}

export const unwidenedPrivateSources = ({
  widenedChannelIds,
  sources,
}: ImportedCircleSourcesOptions) =>
  Array.filter(sources, ({ id, isPrivate }) => isPrivate && !Array.contains(widenedChannelIds, id));

const memberSets = (sources: ReadonlyArray<ImportedCircleSource>) =>
  Array.map(sources, ({ memberSourceIds }) => HashSet.fromIterable(memberSourceIds));

const sharedMembers = (sources: ReadonlyArray<ImportedCircleSource>) =>
  Array.match(memberSets(sources), {
    onEmpty: () => HashSet.empty<string>(),
    onNonEmpty: ([first, ...rest]) =>
      Array.reduce(rest, first, (shared, members) => HashSet.intersection(shared, members)),
  });

const allMembers = (sources: ReadonlyArray<ImportedCircleSource>) =>
  Array.reduce(memberSets(sources), HashSet.empty<string>(), (all, members) =>
    HashSet.union(all, members),
  );

export const privateCircleAudience = (options: ImportedCircleSourcesOptions) => {
  const unwidened = unwidenedPrivateSources(options);

  return pipe(
    Array.isNonEmptyReadonlyArray(unwidened)
      ? sharedMembers(unwidened)
      : allMembers(options.sources),
    HashSet.toValues,
    Array.sort(Order.string),
  );
};

export interface ImportedCirclePrivacyOptions extends ImportedCircleSourcesOptions {
  readonly createVisibility: ImportedCircleVisibility | null;
}

export const importedCirclePrivacy = (options: ImportedCirclePrivacyOptions) => {
  const visibility: ImportedCircleVisibility =
    options.createVisibility === "public" &&
    Array.isEmptyReadonlyArray(unwidenedPrivateSources(options))
      ? "public"
      : "private";

  return {
    visibility,
    memberSourceIds: visibility === "private" ? privateCircleAudience(options) : [],
  };
};

export interface ImportedCircleAdmitsOptions extends ImportedCircleSourcesOptions {
  readonly visibility: ImportedCircleVisibility;
  readonly sourceUserId: string;
}

export const importedCircleAdmits = ({
  visibility,
  sourceUserId,
  ...options
}: ImportedCircleAdmitsOptions) =>
  visibility === "private" || Array.isNonEmptyReadonlyArray(unwidenedPrivateSources(options))
    ? Array.contains(privateCircleAudience(options), sourceUserId)
    : Array.some(options.sources, ({ memberSourceIds }) =>
        Array.contains(memberSourceIds, sourceUserId),
      );
