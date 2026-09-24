export type ImageLinkSource = "direct" | "giphy" | "tenor" | "klipy";

export interface ImageLinkAdapter {
  resolveGif: (url: string, signal: AbortSignal) => Promise<string | null>;
  onOutcome?: (outcome: { source: ImageLinkSource; result: "inserted" | "fallback" }) => void;
}
