import { Array } from "effect";

export type MeasureText = (text: string) => number;

export interface TextFit {
  readonly rowWidth: number;
  readonly stripWidth: number;
  readonly measure: MeasureText;
}

interface WrapOptions {
  readonly text: string;
  readonly width: number;
  readonly measure: MeasureText;
}

const SUBPIXEL_SLACK = 0.5;

export const overflowsLine = ({ text, width, measure }: WrapOptions) =>
  measure(text) > width + SUBPIXEL_SLACK;

export const wrappedLineCount = ({ text, width, measure }: WrapOptions) => {
  const words = Array.filter(text.split(/\s+/u), (word) => word !== "");

  if (words.length === 0 || width <= 0) return 0;

  const { lines } = Array.reduce(words, { lines: 1, line: "" }, (wrap, word) => {
    const joined = wrap.line === "" ? word : `${wrap.line} ${word}`;
    const spill = Math.max(0, Math.ceil(measure(word) / width) - 1);

    if (wrap.line === "" || !overflowsLine({ text: joined, width, measure })) {
      return { lines: wrap.lines + spill, line: joined };
    }

    return { lines: wrap.lines + 1 + spill, line: word };
  });

  return lines;
};

export const fontOf = (element: Element) => {
  const style = getComputedStyle(element);

  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
};

export const canvasTextMeasure = (font: string): MeasureText | undefined => {
  if (typeof OffscreenCanvas === "undefined") return undefined;

  const context = new OffscreenCanvas(1, 1).getContext("2d");

  if (context === null) return undefined;

  context.font = font;

  return (text) => context.measureText(text).width;
};
