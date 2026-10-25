import type { ReintersectRosterPageRow } from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { storyChatPeer, storyOwnPeer, storyRosterMembers } from "./rosterStoryFixtures";

export const storyReintersectPeer = (id = "peer-reintersect", displayName = "Acme") => ({
  ...storyChatPeer({ id, displayName, provider: "slack", channelName: "", rosterCount: 0 }),
  kind: "reintersect" as const,
  chatChannelName: null,
});

export const storyReintersectConnection = (
  peers: ReadonlyArray<ReturnType<typeof storyReintersectPeer>>,
) => {
  const own = storyOwnPeer([]);

  return { ...own, connection: { status: "active", peers: [...own.connection.peers, ...peers] } };
};

export const storyReintersectActors = (count: number, prefix = "partner") =>
  storyRosterMembers(count).map(
    ({ displayName, avatarUrl }, index): ReintersectRosterPageRow => ({
      id: `${prefix}-${index}`,
      displayName,
      avatarUrl,
      kind: "member",
      memberId: null,
      appStreamId: null,
      appInstallId: null,
      personaKey: null,
      sourcePeerId: null,
      externalUserId: null,
      externalWorkspaceName: null,
      profileRefreshedAt: null,
      claimedByMemberId: null,
      personId: null,
      createdAt: 0,
    }),
  );

const PageArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  limit: Schema.Number,
  dir: Schema.Literal("forward", "backward"),
  start: Schema.NullOr(Schema.Struct({ id: Schema.String })),
});

const MemberArgs = Schema.Struct({ search: Schema.optional(Schema.String), id: Schema.String });

const BoundedArgs = Schema.Struct({ limit: Schema.Number });

interface StoryReintersectListOptions {
  readonly actors: ReadonlyArray<ReintersectRosterPageRow>;
  readonly state?: "ready" | "loading" | "error" | "cached";
}

export const storyReintersectList = ({ actors, state = "ready" }: StoryReintersectListOptions) => {
  const views = new Map<string, StoryZeroView>();

  const view = (key: string, current: unknown) => {
    const previous = views.get(key);

    if (previous !== undefined) return previous;

    const details = state === "cached" ? UNKNOWN : COMPLETE;
    const result = { current, details };
    views.set(key, result);

    return result;
  };

  const matching = (search: string | undefined) =>
    actors.filter(({ displayName }) =>
      (displayName ?? "").toLowerCase().includes(search?.toLowerCase() ?? ""),
    );

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    const key = `${queryName}:${JSON.stringify(args)}`;

    if (queryName === "connect.reintersectRoster") {
      const { limit } = Schema.decodeUnknownSync(BoundedArgs)(args);

      return view(key, actors.slice(0, limit));
    }

    if (queryName === "connect.reintersectRosterMember") {
      const { id, search } = Schema.decodeUnknownSync(MemberArgs)(args);

      return view(
        key,
        matching(search).find((actor) => actor.id === id),
      );
    }

    const { limit, dir, start, search } = Schema.decodeUnknownSync(PageArgs)(args);
    const rows = matching(search);
    const at = start === null ? -1 : rows.findIndex(({ id }) => id === start.id);

    if (dir === "forward") return view(key, rows.slice(at + 1, at + 1 + limit));

    const end = start === null ? rows.length : Math.max(0, at);

    return view(key, rows.slice(Math.max(0, end - limit), end).toReversed());
  };
};
