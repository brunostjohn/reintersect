import type { StoryGate } from "@reintersect/effect/schema";
import type {
  HeldGateCheck,
  NarrowedSource,
  NarrowedSourcesOptions,
  RegateGroup,
  SafeGatesOptions,
} from "./types.ts";
import { agentChatStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { coversGate } from "#stories/access/covers";
import { loadAgentChatGates, loadCallGates, loadConversationGates } from "#stories/access/gateOf";
import { RegateEntity } from "./types.ts";

const checkKey = ({ held, target }: HeldGateCheck) => `${held}\u0000${target}`;

export const coverageTarget = (entity: RegateEntity, gate: StoryGate) =>
  RegateEntity.$is("AgentChat")(entity) ? agentChatStoryGate(entity.agentConversationId) : gate;

interface HeldCheckOptions {
  readonly held: StoryGate | null;
  readonly gate: StoryGate;
  readonly target: StoryGate;
}

export const heldCheck = ({ held, gate, target }: HeldCheckOptions) =>
  Option.map(
    Option.filter(Option.fromNullable(held), (current) => current !== gate && current !== target),
    (current): HeldGateCheck => ({ held: current, target }),
  );

export const safeGates = Effect.fn("stories.regate.safeGates")(function* ({
  organizationId,
  checks,
}: SafeGatesOptions) {
  const distinct = Array.dedupeWith(checks, (left, right) => checkKey(left) === checkKey(right));

  const safe = yield* Effect.filter(distinct, ({ held, target }) =>
    coversGate({
      organizationId,
      audience: StoryAudience.Gated({ gate: held }),
      gate: Option.some(target),
    }),
  );

  return HashSet.fromIterable(Array.map(safe, checkKey));
});

interface NeedsNarrowingOptions {
  readonly held: StoryGate | null;
  readonly gate: StoryGate;
  readonly target: StoryGate;
  readonly safe: HashSet.HashSet<string>;
}

export const needsNarrowing = ({ held, gate, target, safe }: NeedsNarrowingOptions) =>
  Option.match(Option.fromNullable(held), {
    onNone: () => true,
    onSome: (current) =>
      current !== gate &&
      current !== target &&
      !HashSet.has(safe, checkKey({ held: current, target })),
  });

const currentGates = Effect.fn("stories.regate.currentGates")(function* ({
  organizationId,
  sources,
}: NarrowedSourcesOptions) {
  const idsOf = (pick: (entity: RegateEntity) => ReadonlyArray<string>) =>
    Array.dedupe(Array.flatMap(sources, ({ entity }) => pick(entity)));
  const postIds = idsOf((entity) =>
    RegateEntity.$is("Conversation")(entity) || RegateEntity.$is("Decision")(entity)
      ? [entity.postId]
      : [],
  );
  const callIds = idsOf((entity) => (RegateEntity.$is("Call")(entity) ? [entity.callId] : []));
  const chatIds = idsOf((entity) =>
    RegateEntity.$is("AgentChat")(entity) ? [entity.agentConversationId] : [],
  );

  const conversations = yield* loadConversationGates({ organizationId, ids: postIds });
  const calls = yield* loadCallGates({ organizationId, ids: callIds });
  const chats = yield* loadAgentChatGates({ organizationId, ids: chatIds });

  return (entity: RegateEntity) =>
    RegateEntity.$match(entity, {
      Conversation: ({ postId }) => HashMap.get(conversations, postId),
      Decision: ({ postId }) => HashMap.get(conversations, postId),
      Call: ({ callId }) => HashMap.get(calls, callId),
      AgentChat: ({ agentConversationId }) => HashMap.get(chats, agentConversationId),
    });
});

export const narrowedSources = Effect.fn("stories.regate.narrowedSources")(function* (
  options: NarrowedSourcesOptions,
) {
  const gateOf = yield* currentGates(options);

  const gated = Array.filterMap(options.sources, (source) =>
    pipe(
      gateOf(source.entity),
      Option.flatten,
      Option.map(
        (gate): NarrowedSource => ({
          ...source,
          gate,
          target: coverageTarget(source.entity, gate),
        }),
      ),
    ),
  );
  const safe = yield* safeGates({
    organizationId: options.organizationId,
    checks: Array.filterMap(gated, heldCheck),
  });

  return Array.filter(gated, ({ held, gate, target }) =>
    needsNarrowing({ held, gate, target, safe }),
  );
});

export const groupsOf = (sources: ReadonlyArray<NarrowedSource>) =>
  Array.map(
    Array.dedupeWith(sources, (left, right) => left.sourceKey === right.sourceKey),
    ({ sourceKey, entity, gate, target }): RegateGroup => ({ sourceKey, entity, gate, target }),
  );
