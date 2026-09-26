import type { ReferenceContextRow } from "@reintersect/zero";

export type ReferenceBlockAction = "chip" | "link" | "refresh" | "copy" | "remove";

export interface ReferenceHost {
  readonly postId: string;
  readonly hostKey: string;
  readonly contexts: () => ReadonlyMap<string, ReferenceContextRow>;
}

export interface ReferenceBlockAuthor {
  readonly name: string;
  readonly imageUrl?: string;
}
