export type CirclePaneContent =
  | { readonly kind: "conversation"; readonly postId: string }
  | { readonly kind: "about" };

export type CirclePaneKind = CirclePaneContent["kind"];

export interface CirclePaneRemembered {
  readonly ready: boolean;
  readonly current: CirclePaneContent | undefined;
  readonly remember: (pane: CirclePaneContent) => void;
  readonly forget: () => void;
}

export type CircleAboutSource = "header" | "hover_card" | "url";
