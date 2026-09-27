import type { PartMeta } from "#assets/partMeta";
import type { DerivedPartKind } from "#assets/types";
import { Option } from "effect";
import { capPartText } from "#assets/textCap";

export interface MakePartOptions {
  readonly kind: DerivedPartKind;
  readonly index: number;
  readonly label: string;
  readonly text: string;
  readonly figureHeavy?: boolean;
  readonly meta?: PartMeta;
}

export const makePart = ({ figureHeavy = false, meta, text, ...part }: MakePartOptions) => {
  const capped = capPartText(text.trim());

  return {
    ...part,
    text: capped,
    charCount: capped.length,
    figureHeavy,
    ocr: false,
    meta: Option.fromNullable(meta),
  };
};

export const partsText = (
  parts: ReadonlyArray<{ readonly label: string; readonly text: string }>,
  marker: string,
) => parts.map(({ label, text }) => `[${marker} ${label}]\n${text}`).join("\n\n");
