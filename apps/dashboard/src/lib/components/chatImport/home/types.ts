import type { HomeCardView } from "./importStage";

export interface ArchiveCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
}

export type HomeCardDoneView = Extract<HomeCardView, { readonly kind: "done" }>;
