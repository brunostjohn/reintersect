import type { StoryCitationRef } from "@reintersect/effect/schema";
import type { StoryBriefMessagePosts } from "./refs.ts";
import type {
  StoryBriefEvidenceKind,
  StoryBriefMaterial,
  StoryBriefNowLine,
  StoryBriefStory,
  StoryBriefStoryMaterial,
  StoryBriefViewer,
} from "./types.ts";
import { Array, DateTime, HashMap, Option, Order, pipe } from "effect";
import { STORY_PHASE_LABELS } from "#stories/write/renderEvidence";
import {
  briefWordingOf,
  evidenceHandlesOf,
  lineHandlesOf,
  shownGatesOf,
  storyMaterialsOf,
} from "./handles.ts";
import { briefReadKey } from "./now.ts";
import { linkedRefKey } from "./refs.ts";
import { briefRefKey } from "./viewers.ts";

const EVIDENCE_KIND_LABELS: Readonly<Record<StoryBriefEvidenceKind, string>> = {
  conversation: "conversation",
  decision: "Decision",
  call: "call",
  agentChat: "agent chat",
};

const isoDate = (at: Date) => DateTime.formatIsoDateUtc(DateTime.unsafeFromDate(at));

export const briefReadOf = (viewer: StoryBriefViewer, story: StoryBriefStory) => ({
  storyId: story.id,
  gates: pipe(
    story.docGates,
    Array.filter((gate) => Array.contains(viewer.gates, gate)),
    Array.dedupe,
    Array.sort(Order.string),
  ),
});

export const briefReadsOf = (viewer: StoryBriefViewer) =>
  Array.map(viewer.stories, (story) => briefReadOf(viewer, story));

interface StoryEntryOptions {
  readonly material: StoryBriefStoryMaterial;
  readonly handleOf: ReadonlyMap<string, string>;
  readonly messagePosts: StoryBriefMessagePosts;
}

const storyEntry = ({ material, handleOf, messagePosts }: StoryEntryOptions) => {
  const { story, handle, sources, now } = material;
  const own = Array.map(sources, ({ ref }) => briefRefKey(ref));
  const evidenceOf = (refs: ReadonlyArray<StoryCitationRef>) =>
    pipe(
      refs,
      Array.filterMap(linkedRefKey(messagePosts)),
      Array.filter((key) => Array.contains(own, key)),
      Array.filterMap((key) => Option.fromNullable(handleOf.get(key))),
      Array.dedupe,
    );

  return {
    id: handle,
    title: story.title,
    phase: STORY_PHASE_LABELS[story.phase],
    phaseSince: isoDate(story.phaseChangedAt),
    waitingOn: story.waitingOn,
    lastActivity: isoDate(story.lastActivityAt),
    whereItStands: Option.getOrNull(
      Option.map(story.whereStands, ({ text, refs }) => ({ text, evidence: evidenceOf(refs) })),
    ),
    now: Array.map(now, ({ line: { text, refs }, id }) =>
      Option.match(id, {
        onNone: () => ({ text, evidence: evidenceOf(refs) }),
        onSome: (lineId) => ({ id: lineId, text, evidence: evidenceOf(refs) }),
      }),
    ),
    phaseChanges: Array.map(story.phaseChanges, (change) => ({
      from: Option.getOrNull(Option.map(change.from, (phase) => STORY_PHASE_LABELS[phase])),
      to: STORY_PHASE_LABELS[change.to],
      at: isoDate(change.at),
      why: Option.getOrNull(change.why),
      evidence: evidenceOf(change.refs),
    })),
    evidence: Array.filterMap(sources, ({ ref, at, moment }) =>
      Option.map(Option.fromNullable(handleOf.get(briefRefKey(ref))), (id) => ({
        id,
        kind: EVIDENCE_KIND_LABELS[ref.kind],
        at: isoDate(at),
        title: Option.getOrNull(moment),
      })),
    ),
  };
};

const escapeTags = (json: string) => json.replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");

export interface BriefMaterialOptions {
  readonly viewer: StoryBriefViewer;
  readonly nowLines: HashMap.HashMap<string, ReadonlyArray<StoryBriefNowLine>>;
  readonly messagePosts: StoryBriefMessagePosts;
  readonly nowMs: number;
}

export const briefMaterialOf = ({
  viewer,
  nowLines,
  messagePosts,
  nowMs,
}: BriefMaterialOptions) => {
  const materials = storyMaterialsOf({
    viewer,
    nowOf: (story) =>
      Option.getOrElse(HashMap.get(nowLines, briefReadKey(briefReadOf(viewer, story))), () =>
        Array.empty<StoryBriefNowLine>(),
      ),
  });
  const { handleOf, evidence } = evidenceHandlesOf(materials);
  const entries = Array.map(materials, (material) =>
    storyEntry({ material, handleOf, messagePosts }),
  );

  return {
    handles: {
      stories: HashMap.fromIterable(
        Array.map(
          materials,
          (material) =>
            [
              material.handle,
              {
                id: material.story.id,
                title: material.story.title,
                gates: material.gates,
                shownGates: shownGatesOf(material),
              },
            ] as const,
        ),
      ),
      evidence,
      lines: lineHandlesOf(materials),
      wording: briefWordingOf({ materials, handleOf }),
    },
    user: Array.join(
      [
        `Today: ${isoDate(new Date(nowMs))}`,
        "",
        "<stories>",
        escapeTags(JSON.stringify(entries)),
        "</stories>",
      ],
      "\n",
    ),
  } satisfies StoryBriefMaterial;
};
