import type {
  CodingReviewEvent,
  CodingReviewFileStatus,
  CodingReviewPatchesResponse,
  CodingReviewPatchTarget,
  CodingReviewResponse,
  CodingReviewScope,
} from "@reintersect/effect/codingReview";

export type ReviewLineSide = "additions" | "deletions";

export interface ReviewFile {
  readonly path: string;
  readonly previousPath?: string;
  readonly status: CodingReviewFileStatus;
  readonly additions: number;
  readonly deletions: number;
  readonly binary: boolean;
  readonly lines: number;
  readonly bytes: number;
  readonly hash: string;
}

export type DiffLineKind = "context" | "addition" | "deletion";

export interface DiffLine {
  readonly kind: DiffLineKind;
  readonly oldLine: number | undefined;
  readonly newLine: number | undefined;
  readonly text: string;
}

export interface DiffHunk {
  readonly header: string;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly lines: ReadonlyArray<DiffLine>;
}

export interface ParsedPatch {
  readonly hunks: ReadonlyArray<DiffHunk>;
}

export type ReviewPatch =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly patch: ParsedPatch }
  | { readonly kind: "binary" }
  | { readonly kind: "empty" }
  | { readonly kind: "tooLarge" }
  | { readonly kind: "notStored" }
  | { readonly kind: "failed" };

export type ReviewPatchKind = ReviewPatch["kind"];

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

export type ReviewTreeNode = ReviewDirectoryNode | ReviewFileNode;

export interface ReviewTreeRow {
  readonly key: string;
  readonly depth: number;
  readonly node: ReviewTreeNode;
}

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

export type ReviewCommentInput = Omit<ReviewComment, "id" | "conversationId">;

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

export interface ReviewPatchSource {
  readonly conversationId: string;
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly repositoryId: string;
}

export interface ReviewPatchesRequest extends ReviewPatchSource {
  readonly files: ReadonlyArray<CodingReviewPatchTarget>;
}

export interface ReviewTransport {
  readonly review: (request: ReviewRequest, signal: AbortSignal) => Promise<CodingReviewResponse>;
  readonly patches: (
    request: ReviewPatchesRequest,
    signal: AbortSignal,
  ) => Promise<CodingReviewPatchesResponse>;
  readonly wake: (conversationId: string) => Promise<unknown>;
  readonly watch: (request: ReviewWatchRequest, listener: ReviewWatchListener) => () => void;
}

export type ReviewStatus = "idle" | "loading" | "ready" | "unavailable" | "failed";

export type ReviewAnnotation =
  | { readonly kind: "draft"; readonly key: string; readonly draft: ReviewDraft }
  | { readonly kind: "comment"; readonly key: string; readonly comment: ReviewComment };

export interface LineTarget {
  readonly side: ReviewLineSide;
  readonly lineNumber: number;
}

export type ReviewRow =
  | {
      readonly type: "file";
      readonly key: string;
      readonly file: ReviewFile;
      readonly patch: ReviewPatch | undefined;
      readonly collapsed: boolean;
    }
  | { readonly type: "gap"; readonly key: string; readonly count: number }
  | {
      readonly type: "line";
      readonly key: string;
      readonly path: string;
      readonly line: DiffLine;
      readonly target: LineTarget;
    }
  | { readonly type: "annotation"; readonly key: string; readonly annotation: ReviewAnnotation };
