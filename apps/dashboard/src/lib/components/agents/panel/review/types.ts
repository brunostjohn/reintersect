import type { CodeViewDiffItem, FileDiffMetadata } from "@pierre/diffs";
import type {
  CodingReviewEvent,
  CodingReviewFileResponse,
  CodingReviewFileStatus,
  CodingReviewPatchesResponse,
  CodingReviewPatchTarget,
  CodingReviewResponse,
  CodingReviewScope,
} from "@reintersect/effect/codingReview";

export type ReviewLineSide = "additions" | "deletions";

export type ReviewFileStatus = CodingReviewFileStatus;

export interface ReviewFile {
  readonly path: string;
  readonly previousPath?: string;
  readonly status: ReviewFileStatus;
  readonly additions: number;
  readonly deletions: number;
  readonly binary: boolean;
  readonly lines: number;
  readonly bytes: number;
  readonly hash: string;
}

export type ReviewPatch =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly diff: FileDiffMetadata }
  | { readonly kind: "binary" }
  | { readonly kind: "empty" }
  | { readonly kind: "tooLarge" }
  | { readonly kind: "notStored" }
  | { readonly kind: "failed" };

export interface ReviewTotals {
  readonly files: number;
  readonly additions: number;
  readonly deletions: number;
}

export interface ReviewDirectoryNode {
  readonly kind: "directory";
  readonly key: string;
  readonly name: string;
  readonly children: ReadonlyArray<ReviewTreeNode>;
}

export interface ReviewFileNode {
  readonly kind: "file";
  readonly key: string;
  readonly name: string;
  readonly file: ReviewFile;
}

export interface ReviewTreeRow {
  readonly key: string;
  readonly depth: number;
  readonly node: ReviewTreeNode;
}

export type ReviewTreeNode = ReviewDirectoryNode | ReviewFileNode;

export interface ReviewLineRange {
  readonly side: ReviewLineSide;
  readonly startLine: number;
  readonly endLine: number;
}

export interface ReviewComment extends ReviewLineRange {
  readonly id: string;
  readonly conversationId: string;
  readonly path: string;
  readonly excerpt: ReadonlyArray<string>;
  readonly body: string;
}

export interface ReviewDraft extends ReviewLineRange {
  readonly key: string;
  readonly path: string;
}

export interface ReviewSelection {
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly repositoryId?: string;
}

export interface ReviewRequest extends ReviewSelection {
  readonly conversationId: string;
  readonly known?: string;
}

export interface ReviewWatchRequest {
  readonly conversationId: string;
  readonly repositoryId?: string;
}

export interface ReviewWatchListener {
  readonly onEvent: (event: CodingReviewEvent) => void;
  readonly onDrop: () => void;
}

export interface ReviewFileRequest {
  readonly conversationId: string;
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly repositoryId: string;
  readonly path: string;
  readonly previousPath?: string;
}

export interface ReviewPatchSource {
  readonly conversationId: string;
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly repositoryId: string;
}

export interface ReviewAnnotationSlot {
  readonly key: string;
}

export type ReviewItem = CodeViewDiffItem<ReviewAnnotationSlot>;

export interface ReviewPatchesRequest {
  readonly conversationId: string;
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly repositoryId: string;
  readonly files: ReadonlyArray<CodingReviewPatchTarget>;
}

export interface ReviewTransport {
  readonly review: (request: ReviewRequest, signal: AbortSignal) => Promise<CodingReviewResponse>;
  readonly patches: (
    request: ReviewPatchesRequest,
    signal: AbortSignal,
  ) => Promise<CodingReviewPatchesResponse>;
  readonly file: (
    request: ReviewFileRequest,
    signal: AbortSignal,
  ) => Promise<CodingReviewFileResponse>;
  readonly wake: (conversationId: string) => Promise<unknown>;
  readonly watch: (request: ReviewWatchRequest, listener: ReviewWatchListener) => () => void;
}

export type ReviewStatus = "idle" | "loading" | "ready" | "unavailable" | "failed";
