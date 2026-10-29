import type {
  StoryBriefAccess,
  StoryBriefReadable,
  StoryBriefSource,
  StoryBriefSourceRef,
  StoryBriefStory,
  StoryBriefViewer,
} from "./types.ts";
import { createHash, createHmac } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import {
  type ParsedStoryGate,
  parseStoryGate,
  STORY_BRIEF_MAX_STORIES,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Redacted } from "effect";
import { readersOfGates } from "#stories/access/readers";

const PRIVATE_GATE_KINDS: ReadonlyArray<ParsedStoryGate["_tag"]> = ["Pair", "AgentChat", "Member"];

const STORY_BRIEF_KEY_DOMAIN = "story-brief:v1";

export interface StoryBriefKeyOptions {
  readonly secret: Option.Option<Redacted.Redacted>;
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly gates: ReadonlyArray<StoryGate>;
}

const keyDigest = (secret: Option.Option<Redacted.Redacted>) =>
  Option.match(secret, {
    onNone: () => createHash("sha256"),
    onSome: (key) => createHmac("sha256", Redacted.value(key)),
  });

export const storyBriefKey = ({ secret, organizationId, storyIds, gates }: StoryBriefKeyOptions) =>
  keyDigest(secret)
    .update(
      Array.join(
        [
          STORY_BRIEF_KEY_DOMAIN,
          organizationId,
          Array.join(Array.sort(Array.dedupe(storyIds), Order.string), ","),
          Array.join(Array.sort(Array.dedupe(gates), Order.string), ","),
        ],
        "\n",
      ),
    )
    .digest("hex");

export const audienceGates = (story: StoryBriefReadable) =>
  StoryAudience.$match(story.audience, {
    Workspace: () => Array.empty<StoryGate>(),
    Gated: ({ gate }) => [gate],
  });

const sourceGates = (story: StoryBriefReadable) =>
  Array.getSomes(Array.map(story.sources, ({ gate }) => gate));

const contentGates = (story: StoryBriefReadable) => [...story.docGates, ...sourceGates(story)];

export interface LoadBriefAccessOptions {
  readonly organizationId: string;
  readonly stories: ReadonlyArray<StoryBriefReadable>;
  readonly sentenceGates: ReadonlyArray<StoryGate>;
}

export const loadBriefAccess = Effect.fn("stories.brief.loadAccess")(function* ({
  organizationId,
  stories,
  sentenceGates,
}: LoadBriefAccessOptions) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { organizationId, deactivated: false },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  const readers = yield* readersOfGates({
    organizationId,
    gates: Array.dedupe([
      ...Array.flatMap(stories, (story) => [...audienceGates(story), ...contentGates(story)]),
      ...sentenceGates,
    ]),
  });

  return {
    memberIds: Array.map(members, ({ id }) => id),
    readers,
  } satisfies StoryBriefAccess;
});

export const passesGateFor = (access: StoryBriefAccess, memberId: string) => (gate: StoryGate) =>
  Option.exists(HashMap.get(access.readers, gate), HashSet.has(memberId));

const readsStoryFor = (access: StoryBriefAccess, memberId: string) => {
  const passes = passesGateFor(access, memberId);

  return (story: StoryBriefReadable) =>
    StoryAudience.$match(story.audience, {
      Workspace: () => true,
      Gated: ({ gate }) => passes(gate),
    });
};

export const briefNeedsPrivacy = ({ stories, gates }: StoryBriefViewer) =>
  Array.some([...gates, ...Array.flatMap(stories, audienceGates)], (gate) =>
    Array.contains(PRIVATE_GATE_KINDS, parseStoryGate(gate)._tag),
  );

export const sourceVisibleTo =
  (passes: (gate: StoryGate) => boolean) =>
  ({ gate }: StoryBriefSource) =>
    Option.match(gate, { onNone: () => true, onSome: passes });

export const briefRefKey = ({ kind, id }: StoryBriefSourceRef) => `${kind}:${id}`;

export interface ReadableRefsOptions {
  readonly access: StoryBriefAccess;
  readonly stories: ReadonlyArray<StoryBriefReadable>;
  readonly memberId: string;
}

export const readableRefsFor = ({ access, stories, memberId }: ReadableRefsOptions) => {
  const visible = sourceVisibleTo(passesGateFor(access, memberId));

  return HashSet.fromIterable(
    pipe(
      stories,
      Array.filter(readsStoryFor(access, memberId)),
      Array.flatMap((story) => [
        briefRefKey({ kind: "story", id: story.id }),
        ...pipe(
          story.sources,
          Array.filter(visible),
          Array.map(({ ref }) => briefRefKey(ref)),
        ),
      ]),
    ),
  );
};

export interface BriefViewersOptions {
  readonly secret: Option.Option<Redacted.Redacted>;
  readonly organizationId: string;
  readonly stories: ReadonlyArray<StoryBriefStory>;
  readonly access: StoryBriefAccess;
}

export const briefViewersOf = ({ secret, organizationId, stories, access }: BriefViewersOptions) =>
  Array.filterMap(access.memberIds, (memberId) => {
    const readable = Array.take(
      Array.filter(stories, readsStoryFor(access, memberId)),
      STORY_BRIEF_MAX_STORIES,
    );
    const gates = pipe(
      Array.flatMap(readable, contentGates),
      Array.filter(passesGateFor(access, memberId)),
      Array.dedupe,
      Array.sort(Order.string),
    );

    return Option.liftPredicate(
      {
        memberId,
        stories: readable,
        gates,
        key: storyBriefKey({
          secret,
          organizationId,
          storyIds: Array.map(readable, ({ id }) => id),
          gates,
        }),
      } satisfies StoryBriefViewer,
      () => Array.isNonEmptyReadonlyArray(readable),
    );
  });
