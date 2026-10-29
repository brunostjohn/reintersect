import type { EvidenceLoadOptions, EvidenceSource, GatherEvidenceOptions } from "./types.ts";
import { STORY_UNGATED_KEY, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, type DateTime, Effect, Option, pipe, Schema } from "effect";
import { loadAgentAnswers } from "./agentAnswers.ts";
import { loadCallEvidence } from "./calls.ts";
import { loadCardEvidence } from "./cards.ts";
import { loadCodingSessionEvidence } from "./codingSessions.ts";
import { loadDecisionEvidence } from "./decisions.ts";
import { loadDmExcerpts } from "./dmExcerpts.ts";
import { isAfterSince } from "./draft.ts";
import { loadMessageCandidates } from "./messages.ts";
import { keyEvidence, rankMessages } from "./rank.ts";
import { loadStatusChangeEvidence } from "./statusChanges.ts";

const sourceGate = (gateKey: string) =>
  Option.orElse(
    Option.map(
      Option.liftPredicate(gateKey, (key) => key === STORY_UNGATED_KEY),
      () => null,
    ),
    () => Schema.decodeUnknownOption(StoryGateSchema)(gateKey),
  );

const joinedSince = (since: Option.Option<DateTime.Utc>, source: EvidenceSource) =>
  isAfterSince(since, source.createdAt) ||
  Option.exists(Option.fromNullable(source.stateChangedAt), (at) => isAfterSince(since, at));

const loadEvidenceGroup = Effect.fn("stories.write.evidenceGroup")(function* (
  load: EvidenceLoadOptions,
) {
  const messages = yield* loadMessageCandidates(load);
  const statusChanges = yield* loadStatusChangeEvidence(load);
  const cards = yield* loadCardEvidence(load);
  const decisions = yield* loadDecisionEvidence(load);
  const calls = yield* loadCallEvidence(load);
  const dmExcerpts = yield* loadDmExcerpts(load);
  const agentAnswers = yield* loadAgentAnswers(load);
  const codingSessions = yield* loadCodingSessionEvidence(load);

  return {
    messages,
    moments: [...statusChanges.moments, ...decisions.moments],
    waitingOn: cards.waitingOn,
    drafts: [
      ...statusChanges.drafts,
      ...cards.drafts,
      ...decisions.drafts,
      ...calls,
      ...dmExcerpts,
      ...agentAnswers,
      ...codingSessions,
    ],
  };
});

export const gatherEvidence = Effect.fn("stories.write.evidence")(function* ({
  organizationId,
  storyId,
  pass,
  covered,
  since,
  sources,
}: GatherEvidenceOptions) {
  const allowed = Array.filterMap(sources, (row) =>
    pipe(
      Option.liftPredicate(row, ({ state }) => state === "active" && row.storyId === storyId),
      Option.flatMap((active) =>
        Option.map(sourceGate(active.gateKey), (gate) => ({ ...active, gate })),
      ),
      Option.filter(({ gate }) => covered(gate)),
    ),
  );
  const [kept, joined] = Array.partition(allowed, (source) => joinedSince(since, source));
  const groups = yield* Effect.forEach(
    [
      { organizationId, sources: joined, since: Option.none<DateTime.Utc>() },
      { organizationId, sources: kept, since },
    ],
    loadEvidenceGroup,
  );

  const entries = keyEvidence([
    ...rankMessages({
      messages: Array.flatMap(groups, ({ messages }) => messages),
      moments: Array.flatMap(groups, ({ moments }) => moments),
      waitingOn: Array.flatMap(groups, ({ waitingOn }) => waitingOn),
    }),
    ...Array.flatMap(groups, ({ drafts }) => drafts),
  ]);

  yield* Effect.annotateCurrentSpan({
    "stories.write.storyId": storyId,
    "stories.write.pass": pass._tag,
    "stories.write.evidence.sources": allowed.length,
    "stories.write.evidence.joinedSources": joined.length,
    "stories.write.evidence.entries": entries.length,
  });

  return entries;
});
