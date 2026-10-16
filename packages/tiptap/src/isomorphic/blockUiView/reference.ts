export type ReferenceDisplay = "chip" | "block" | "link";

export interface ReferenceDisplayOptions {
  readonly requested: ReferenceDisplay;
  readonly hasBlockPreview: boolean;
  readonly ready: boolean;
}

export const referenceDisplay = ({
  requested,
  hasBlockPreview,
  ready,
}: ReferenceDisplayOptions): ReferenceDisplay =>
  requested === "block" && !(hasBlockPreview && ready) ? "chip" : requested;
