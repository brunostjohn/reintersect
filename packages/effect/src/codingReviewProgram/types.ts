import type { CodingReviewPatchTarget, CodingReviewScope } from "#codingReview";

export type ReviewProgramCommand = "diff" | "patches" | "file" | "watch";

export interface ReviewProgramReferences {
  readonly defaultBranch: string;
  readonly baseSha: string | null;
}

export interface ReviewProgramDiffInput extends ReviewProgramReferences {
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly known?: string;
}

export interface ReviewProgramPatchesInput extends ReviewProgramReferences {
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly files: ReadonlyArray<CodingReviewPatchTarget>;
}

export interface ReviewProgramFileInput extends ReviewProgramReferences {
  readonly scope: CodingReviewScope;
  readonly commit?: string;
  readonly path: string;
  readonly previousPath?: string;
}

export interface ReviewProgramWatchInput {
  readonly maxSeconds: number;
}

export type ReviewProgramInput =
  | ReviewProgramDiffInput
  | ReviewProgramPatchesInput
  | ReviewProgramFileInput
  | ReviewProgramWatchInput;
