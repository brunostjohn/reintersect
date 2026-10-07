import type { ImportedCircleVisibility as CircleVisibility } from "#chatImport/privacy";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { isPrivateThreadKind } from "#chatImport/privacy";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";

interface PrivacyChannel {
  readonly id: string;
  readonly kind: string;
  readonly isPrivate: boolean;
}

interface PrivacyTeam {
  readonly id: string;
  readonly visibility: CircleVisibility;
}

type PrivacyTarget =
  | { readonly _tag: "existing"; readonly teamId: string }
  | { readonly _tag: "create"; readonly visibility: CircleVisibility };

interface PrivacyGroup {
  readonly groupId: string;
  readonly channelIds: ReadonlyArray<string>;
  readonly widenedChannelIds: ReadonlyArray<string>;
  readonly target: PrivacyTarget;
}

interface PrivacyFold {
  readonly channelId: string;
  readonly groupId: string;
}

export interface GroupPrivacy {
  readonly groupId: string;
  readonly privateSourceIds: ReadonlyArray<string>;
  readonly privateThreadIds: ReadonlyArray<string>;
  readonly widenedChannelIds: ReadonlyArray<string>;
  readonly createVisibility: CircleVisibility | null;
}

export interface ConfirmGroupPrivacyOptions {
  readonly groups: ReadonlyArray<PrivacyGroup>;
  readonly folds: ReadonlyArray<PrivacyFold>;
  readonly channelsById: HashMap.HashMap<string, PrivacyChannel>;
  readonly teams: ReadonlyArray<PrivacyTeam>;
  readonly generalGroupIds: HashSet.HashSet<string>;
}

const isPrivateThread = ({ kind }: PrivacyChannel) => isPrivateThreadKind(kind);

const invalidGroups = (message: string) =>
  Effect.fail(new InvalidArgumentException({ message, argumentName: "groups" }));

interface GroupSourcesOptions {
  readonly group: PrivacyGroup;
  readonly foldIds: ReadonlyArray<string>;
  readonly channelsById: HashMap.HashMap<string, PrivacyChannel>;
}

const groupSources = ({ group, foldIds, channelsById }: GroupSourcesOptions) => {
  const sources = [...group.channelIds, ...foldIds];
  const matching = (predicate: (channel: PrivacyChannel) => boolean) =>
    Array.filter(sources, (id) => Option.exists(HashMap.get(channelsById, id), predicate));
  const privateSourceIds = matching(({ isPrivate }) => isPrivate);
  const widened = HashSet.fromIterable(group.widenedChannelIds);

  return {
    sources,
    privateSourceIds,
    privateThreadIds: matching(isPrivateThread),
    widensOnlyPrivate: Array.every(group.widenedChannelIds, (id) =>
      Array.contains(privateSourceIds, id),
    ),
    fullyWidened: Array.every(privateSourceIds, (id) => HashSet.has(widened, id)),
  };
};

type GroupSources = ReturnType<typeof groupSources>;

interface GroupPrivacyOptions {
  readonly group: PrivacyGroup;
  readonly sources: GroupSources;
  readonly teamVisibility: HashMap.HashMap<string, CircleVisibility>;
  readonly isGeneral: boolean;
}

const confirmOneGroup = Effect.fn("chatImport.confirmOneGroupPrivacy")(function* ({
  group,
  sources,
  teamVisibility,
  isGeneral,
}: GroupPrivacyOptions) {
  const { privateSourceIds, privateThreadIds, fullyWidened } = sources;
  const ownThreadCircle =
    sources.sources.length === 1 &&
    group.target._tag === "create" &&
    Array.isEmptyReadonlyArray(group.widenedChannelIds);
  const privacy = (
    widenedChannelIds: ReadonlyArray<string>,
    createVisibility: CircleVisibility | null,
  ): GroupPrivacy => ({
    groupId: group.groupId,
    privateSourceIds,
    privateThreadIds,
    widenedChannelIds: Array.dedupe(widenedChannelIds),
    createVisibility,
  });

  if (!sources.widensOnlyPrivate) {
    return yield* invalidGroups("Only this Circle's private channels can be widened.");
  }

  const publicTarget =
    group.target._tag === "existing"
      ? Option.contains(HashMap.get(teamVisibility, group.target.teamId), "public")
      : group.target.visibility === "public";

  if (
    isGeneral &&
    !(publicTarget && fullyWidened && Array.isEmptyReadonlyArray(privateThreadIds))
  ) {
    return yield* invalidGroups(
      "The General Circle stays public and only takes channels everyone may read.",
    );
  }

  if (Array.isNonEmptyReadonlyArray(privateThreadIds) && !ownThreadCircle) {
    return yield* invalidGroups("A private thread gets a private Circle of its own.");
  }

  if (group.target._tag === "existing") {
    const widensPublicCircle =
      Option.contains(HashMap.get(teamVisibility, group.target.teamId), "public") && !fullyWidened;

    if (widensPublicCircle) {
      return yield* new NotAllowedException({
        message: "A private channel can't join a public Circle unless you confirm it.",
      });
    }

    return privacy(group.widenedChannelIds, null);
  }

  return group.target.visibility === "public" && fullyWidened
    ? privacy(group.widenedChannelIds, "public")
    : privacy([], "private");
});

export const confirmGroupPrivacy = Effect.fn("chatImport.confirmGroupPrivacy")(function* ({
  groups,
  folds,
  channelsById,
  teams,
  generalGroupIds,
}: ConfirmGroupPrivacyOptions) {
  const teamVisibility = HashMap.fromIterable(
    Array.map(teams, ({ id, visibility }) => [id, visibility] as const),
  );
  const foldsByGroup = Array.groupBy(folds, ({ groupId }) => groupId);

  yield* Effect.fail(
    new InvalidArgumentException({
      message: "A private thread can't fold into a conversation.",
      argumentName: "folds",
    }),
  ).pipe(
    Effect.when(() =>
      Array.some(folds, ({ channelId }) =>
        Option.exists(HashMap.get(channelsById, channelId), isPrivateThread),
      ),
    ),
  );

  return yield* Effect.forEach(groups, (group) =>
    confirmOneGroup({
      group,
      sources: groupSources({
        group,
        foldIds: Array.map(foldsByGroup[group.groupId] ?? [], ({ channelId }) => channelId),
        channelsById,
      }),
      teamVisibility,
      isGeneral: HashSet.has(generalGroupIds, group.groupId),
    }),
  );
});

export const privacyCounts = (privacy: ReadonlyArray<GroupPrivacy>) => {
  const widened = Array.filter(privacy, ({ widenedChannelIds }) =>
    Array.isNonEmptyReadonlyArray(widenedChannelIds),
  );

  return {
    private_channels: pipe(
      privacy,
      Array.flatMap(({ privateSourceIds, privateThreadIds }) =>
        Array.difference(privateSourceIds, privateThreadIds),
      ),
    ).length,
    private_channels_widened: Array.flatMap(widened, ({ widenedChannelIds }) => widenedChannelIds)
      .length,
    circles_widened: widened.length,
    private_threads_included: Array.flatMap(privacy, ({ privateThreadIds }) => privateThreadIds)
      .length,
  };
};
