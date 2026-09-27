import { Array } from "effect";
import { makePart, partsText } from "#assets/derivedPart";
import { FIGURE_HEAVY_MAX_CHARS } from "#assets/limits";

export interface SlideDraft {
  readonly label: string;
  readonly body: string;
  readonly notes: string;
}

const slideText = ({ body, notes }: SlideDraft) =>
  notes.length === 0 ? body : `${body}\n\nNotes:\n${notes}`;

export const slideDocument = (slides: ReadonlyArray<SlideDraft>) => ({
  text: partsText(
    Array.map(slides, (slide) => ({ label: slide.label, text: slideText(slide) })),
    "slide",
  ),
  parts: Array.map(slides, (slide, index) =>
    makePart({
      kind: "slide",
      index,
      label: slide.label,
      text: slideText(slide),
      figureHeavy: slide.body.length < FIGURE_HEAVY_MAX_CHARS,
    }),
  ),
});
