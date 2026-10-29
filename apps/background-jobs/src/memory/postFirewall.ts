import type { MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import type { ActorKind } from "@reintersect/database/generatedClient";
import type { PostReplyEvent } from "#memory/postEntries";
import type { MemoryLinkedRecord } from "#memory/sourceLinks";
import { Array, Effect, type HashMap, HashSet, Match, Option, pipe } from "effect";
import { deliveryPolicy } from "#connect/policy";
import { linksFor, sharedLinkedRecord } from "#memory/sourceLinks";
import { connectedCirclePeerId } from "#services/connectedCircles";

export type PostMemoryRun = "open" | "shared" | "local";

interface PolicyRow {
  readonly internal: boolean;
  readonly author: { readonly kind: ActorKind };
}

export interface PostFirewallRoot {
  readonly id: string;
  readonly appStreamId: string | null;
  readonly author: { readonly kind: ActorKind };
  readonly teamId: string;
}

interface LocalEventIdsOptions {
  readonly events: ReadonlyArray<PostReplyEvent>;
  readonly root: PostFirewallRoot;
  readonly sourcePeerId: string;
}

const localEventIds = ({ events, root, sourcePeerId }: LocalEventIdsOptions) => {
  const crosses = (objectKind: "post" | "reply", row: PolicyRow) =>
    deliveryPolicy({
      op: "insert",
      objectKind,
      sourcePeerId,
      source: Option.some({
        internal: row.internal,
        rootAppStreamId: root.appStreamId,
        authorKind: row.author.kind,
        rootAuthorKind: root.author.kind,
        registeredOriginPeerId: Option.none(),
      }),
    })._tag === "apply";
  const replyCrosses = (reply: NonNullable<PostReplyEvent["reply"]>) =>
    crosses("reply", reply) &&
    Option.match(Option.fromNullable(reply.repliesTo), {
      onNone: () => true,
      onSome: (parent) => crosses("reply", parent),
    });
  const rootCrosses = crosses("post", { internal: false, author: root.author });

  return HashSet.fromIterable([
    ...(rootCrosses ? [] : [root.id]),
    ...Array.filterMap(events, ({ id, reply }) =>
      pipe(
        Option.fromNullable(reply),
        Option.filter((row) => !replyCrosses(row)),
        Option.as(id),
      ),
    ),
  ]);
};

export const loadPostFirewall = Effect.fn("memory.postFirewall.load")(
  (root: PostFirewallRoot, events: ReadonlyArray<PostReplyEvent>) =>
    connectedCirclePeerId(root.teamId).pipe(
      Effect.map(Option.map((sourcePeerId) => localEventIds({ events, root, sourcePeerId }))),
    ),
);

export interface PostEntryLinksOptions {
  readonly firewall: Option.Option<HashSet.HashSet<string>>;
  readonly key: string;
  readonly links: HashMap.HashMap<string, ReadonlyArray<MemoryLinkedRecord>>;
}

export const postEntryLinks = ({ firewall, key, links }: PostEntryLinksOptions) => {
  const found = linksFor(links, key);

  return Option.exists(firewall, (localIds) => !HashSet.has(localIds, key))
    ? Array.map(found, sharedLinkedRecord)
    : found;
};

interface PostMemoryRunSlice<Entry> {
  readonly entries: ReadonlyArray<Entry>;
  readonly next: Option.Option<Entry>;
  readonly run: PostMemoryRun;
}

export const firstPostMemoryRun = <Entry extends { readonly eventId: string }>(
  entries: ReadonlyArray<Entry>,
  firewall: Option.Option<HashSet.HashSet<string>>,
) =>
  Option.match(firewall, {
    onNone: () =>
      ({ entries, next: Option.none(), run: "open" }) satisfies PostMemoryRunSlice<Entry>,
    onSome: (localIds) => {
      const local = (entry: Entry) => HashSet.has(localIds, entry.eventId);
      const leadingLocal = Option.exists(Array.head(entries), local);
      const [run, rest] = Array.span(entries, (entry) => local(entry) === leadingLocal);

      return {
        entries: run,
        next: Array.head(rest),
        run: leadingLocal ? "local" : "shared",
      } satisfies PostMemoryRunSlice<Entry>;
    },
  });

export const postRunEnd = <Event extends { readonly id: string }>(
  events: ReadonlyArray<Event>,
  next: Option.Option<{ readonly eventId: string }>,
) =>
  Option.match(next, {
    onNone: () => Array.last(events),
    onSome: ({ eventId }) =>
      pipe(
        Array.findFirstIndex(events, ({ id }) => id === eventId),
        Option.flatMap((index) => Array.get(events, index - 1)),
      ),
  });

export interface PostRunReadScopesOptions {
  readonly circle: MemoryScopeCircle;
  readonly privateSource: boolean;
  readonly run: PostMemoryRun;
}

export const postRunReadScopes = ({ circle, privateSource, run }: PostRunReadScopesOptions) => {
  const workspace: ReadonlyArray<MemoryScope> = privateSource
    ? []
    : [{ kind: "workspace", organizationId: circle.organizationId }];

  return Match.value(run).pipe(
    Match.withReturnType<ReadonlyArray<MemoryScope>>(),
    Match.when("open", () => [circle, ...workspace]),
    Match.when("shared", () => [circle]),
    Match.when("local", () => workspace),
    Match.exhaustive,
  );
};
