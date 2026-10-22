import type { JSONContent } from "@tiptap/core";
import type { HashMap, HashSet } from "effect";

export interface TextMatch<A> {
  readonly index: number;
  readonly length: number;
  readonly value: A;
}

export type TextSegment<A> =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "match"; readonly value: A };

export type TextNodeTransform = (node: JSONContent, text: string) => ReadonlyArray<JSONContent>;

export interface ShortcodeCustomEmoji {
  readonly id: string;
  readonly name: string;
}

export interface SharedCallTarget {
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly title: string | null;
}

export interface SharedPublicTarget {
  readonly url: string;
  readonly title: string;
}

export interface SharedDocumentScope {
  readonly teamId: string | null;
  readonly sharedIds: HashSet.HashSet<string>;
  readonly personMentionIds?: HashMap.HashMap<string, string>;
  readonly calls: HashMap.HashMap<string, SharedCallTarget>;
  readonly blockMirrors?: HashMap.HashMap<string, string>;
  readonly publicLinks?: HashMap.HashMap<string, SharedPublicTarget>;
}

export interface ViewerCallTarget extends SharedCallTarget {
  readonly url: string;
}

export interface ViewerDecisionTarget {
  readonly title: string;
  readonly url: string;
}

export interface ViewerMessageTarget {
  readonly url: string;
}

export interface ViewerDocumentScope extends SharedDocumentScope {
  readonly calls: HashMap.HashMap<string, ViewerCallTarget>;
  readonly decisions: HashMap.HashMap<string, ViewerDecisionTarget>;
  readonly messages?: HashMap.HashMap<string, ViewerMessageTarget>;
  readonly conversationUrl: (postId: string) => string;
}
