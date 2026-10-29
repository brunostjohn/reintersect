import type { StoryGate } from "@reintersect/effect/schema";
import type {
  LeakViolationReason,
  NormalizeRejectionReason,
  PendingWrite,
  Projection,
  Signature,
  StoryStreamState,
  StoryStreams,
  ViewFoldRejectionReason,
} from "@reintersect/story-doc";
import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type * as Y from "yjs";
import type { StoryFragmentInvalidReason } from "#collab/types";
import { project, storyDocGates } from "@reintersect/story-doc";
import { Array, Data, HashMap, type HashSet, type Option } from "effect";
import { anchorIdFor } from "#collab/owner/anchorIds";

export const STORY_VIEW_FAILURE_LIMIT = 3;

export type ClientMutableViewDoc = Y.Doc;

export type LensMutableCoreDoc = Y.Doc;

export interface OwnerView {
  readonly room: string;
  readonly epoch: number;
  readonly signature: Signature;
  readonly ydoc: ClientMutableViewDoc;
  readonly projection: Projection;
  readonly projectedFrom: Node;
  readonly dirty: boolean;
  readonly failures: number;
  readonly lastCoreSeq: number;
  readonly heldBase: Option.Option<Node>;
}

export interface OwnerStory {
  readonly storyId: string;
  readonly schema: ProseMirrorSchema;
  readonly salt: string;
  readonly coreDoc: LensMutableCoreDoc;
  readonly core: Node;
  readonly coreSeq: number;
  readonly views: HashMap.HashMap<string, OwnerView>;
  readonly writes: ReadonlyArray<PendingWrite>;
  readonly streams: StoryStreams;
  readonly gateUniverse: HashSet.HashSet<StoryGate>;
}

export interface PersistedView {
  readonly base: Node;
  readonly lensVersion: number;
}

export type ViewRegistration =
  | "initialised"
  | "replaced"
  | "resumed"
  | "caughtUp"
  | "reconciled"
  | "held";

export type RegisterViewResult = Data.TaggedEnum<{
  Registered: {
    readonly story: OwnerStory;
    readonly registration: ViewRegistration;
    readonly dropped: number;
  };
  NeedsNewEpoch: Record<never, never>;
  LeakRefused: { readonly reason: LeakViolationReason };
}>;

export const RegisterViewResult = Data.taggedEnum<RegisterViewResult>();

export type ViewFailureReason =
  | StoryFragmentInvalidReason
  | NormalizeRejectionReason
  | ViewFoldRejectionReason;

export type ViewHold = "retrying" | "held" | "stillHeld";

export interface InvalidView {
  readonly sigHash: string;
  readonly reason: ViewFailureReason;
  readonly failures: number;
  readonly hold: ViewHold;
}

interface OwnerStoryOptions {
  readonly storyId: string;
  readonly schema: ProseMirrorSchema;
  readonly salt: string;
  readonly coreDoc: LensMutableCoreDoc;
  readonly core: Node;
  readonly coreSeq: number;
}

interface ProjectViewOptions {
  readonly story: Pick<OwnerStory, "schema" | "salt">;
  readonly core: Node;
  readonly signature: Signature;
}

export const ownerStory = (options: OwnerStoryOptions) => ({
  ...options,
  views: HashMap.empty<string, OwnerView>(),
  writes: Array.empty<PendingWrite>(),
  streams: new Map<string, StoryStreamState>(),
  gateUniverse: storyDocGates(options.core),
});

export const projectView = ({ story, core, signature }: ProjectViewOptions) =>
  project(core, {
    schema: story.schema,
    signature,
    anchorId: anchorIdFor({ salt: story.salt, sigHash: signature.sigHash }),
  });

export const withView = (story: OwnerStory, view: OwnerView) => ({
  ...story,
  views: HashMap.set(story.views, view.signature.sigHash, view),
});
