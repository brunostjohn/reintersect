import type { ChatCapableCircle } from "@reintersect/database/circleChat";
import type { QueryResultType } from "@reintersect/database/zero";
import type { TeamKind } from "@reintersect/effect/schema";
import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";

export type ComposerSource = { type: "working" } | { type: "draft"; draftId: string };
export type SavedDraftRow = NonNullable<QueryResultType<typeof queries.postDrafts.byId>>;
export type ResolvedComposerSource = { type: "working" } | { type: "draft"; draft: SavedDraftRow };

export interface ComposerEditors {
  title: TiptapController;
  content: TiptapController;
}

export interface ComposerMutation {
  client: Promise<boolean>;
  server: Promise<boolean>;
}

export type CloseDecision =
  | { type: "close" }
  | { type: "confirm" }
  | { type: "saving"; mutation: ComposerMutation }
  | { type: "blocked"; reason: "saving" | "uploading" };

export interface SaveAsDraftCapability {
  readonly canSave: boolean;
  save: () => ComposerMutation | undefined;
  discard: () => void;
}

export type PublicationServerSettlement =
  | { outcome: "accepted" }
  | { outcome: "rejected"; composerOpen: boolean; onOptimisticPath: boolean };

export interface ComposerPublicationAttempt {
  settleClient: (outcome: "accepted" | "rejected") => void;
  settleServer: (settlement: PublicationServerSettlement) => ComposerSource | null;
}

export interface ComposerPersistence {
  teamId: string | null;
  readonly capturesAbandonment: boolean;
  readonly hasUnresolvedUploads: boolean;
  readonly publicationDraftId: string | undefined;
  readonly saveAsDraft?: SaveAsDraftCapability;
  requestClose: (intent: "explicit" | "passive") => CloseDecision;
  beginPublish: () => ComposerPublicationAttempt;
}

export interface ComposerSeed {
  title: JSONContent;
  content: JSONContent;
}

export interface ComposerCircle {
  id: string;
  slug: string;
}

export interface ComposerMembership {
  readonly team?: { readonly id: string; readonly kind: TeamKind } | null;
}

export interface ComposerConnectedCircle extends ChatCapableCircle {
  readonly id: string;
}

export interface SimilarSearchOutcome {
  outcome: "failed" | "no_results" | "not_run" | "pending" | "results";
  queryCount: number;
  resultCount: number;
}

export interface PostComposerSessionOptions extends ComposerEditors {
  autoFocus: boolean;
  persistence: ComposerPersistence;
  selectedCircle: () => ComposerCircle | undefined;
  similarSearchOutcome: () => SimilarSearchOutcome;
  focusCircleSelector: () => void;
  finalizeClose: (reason: ComposerCloseReason) => void;
}

export type ComposerCloseReason = "dismissed" | "navigated" | "posted";
