import type { CompiledNode, ErrorPath, ParagraphInferenceState } from "@/internal/types";
import { Array, pipe } from "effect";

const paragraph = (children: ReadonlyArray<CompiledNode>, path: ErrorPath) =>
  ({
    category: "block",
    name: "paragraph",
    node: {
      ...(children.length > 0
        ? {
            content: pipe(
              children,
              Array.map(({ node }) => node),
            ),
          }
        : {}),
      type: "paragraph",
    },
    path,
  }) satisfies CompiledNode;

const flushInline = (state: ParagraphInferenceState): ParagraphInferenceState =>
  state.inline.length === 0
    ? state
    : {
        inline: [],
        output: pipe(
          state.output,
          Array.append(paragraph(state.inline, state.inline[0]?.path ?? [])),
        ),
      };

export const inferParagraphs = (children: ReadonlyArray<CompiledNode>) =>
  pipe(
    children,
    Array.reduce(
      { inline: [], output: [] } as ParagraphInferenceState,
      (state, child): ParagraphInferenceState => {
        if (child.category === "inline") {
          return { inline: pipe(state.inline, Array.append(child)), output: state.output };
        }

        const flushed = flushInline(state);
        return { inline: flushed.inline, output: pipe(flushed.output, Array.append(child)) };
      },
    ),
    flushInline,
    ({ output }) => output,
  );

export const makeEmptyParagraph = (path: ErrorPath) => paragraph([], path);
