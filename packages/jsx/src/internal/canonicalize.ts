import type { CompiledNode, ReintersectDocumentNode } from "@/internal/types";
import { Array, Effect, Option, pipe } from "effect";
import { errorFields, ReintersectDocumentEmptyError } from "@/internal/errors";
import { makeDocumentInput } from "@/internal/types";

const isEmptyParagraph = (node: ReintersectDocumentNode) =>
  node.type === "paragraph" &&
  (!node.content?.length ||
    pipe(
      node.content,
      Array.every(
        (child) =>
          child.type === "hardBreak" ||
          (child.type === "text" && (child.text?.trim().length ?? 0) === 0),
      ),
    ));

const trimTextStart = (node: ReintersectDocumentNode) => {
  if (node.type === "hardBreak") return Option.none<ReintersectDocumentNode>();
  if (node.type !== "text") return Option.some(node);

  const text = node.text?.trimStart() ?? "";
  return text.length > 0 ? Option.some({ ...node, text }) : Option.none();
};

const trimTextEnd = (node: ReintersectDocumentNode) => {
  if (node.type === "hardBreak") return Option.none<ReintersectDocumentNode>();
  if (node.type !== "text") return Option.some(node);

  const text = node.text?.trimEnd() ?? "";
  return text.length > 0 ? Option.some({ ...node, text }) : Option.none();
};

const trimParagraphEdge = (
  node: ReintersectDocumentNode,
  direction: "end" | "start",
): ReintersectDocumentNode => {
  if (node.type !== "paragraph" || !node.content?.length) return node;

  const ordered = direction === "start" ? node.content : pipe(node.content, Array.reverse);
  const trim = direction === "start" ? trimTextStart : trimTextEnd;
  const remaining = pipe(
    ordered,
    Array.dropWhile((child) => trim(child)._tag === "None"),
  );
  const head = pipe(remaining, Array.head, Option.flatMap(trim));
  if (head._tag === "None") return { type: "paragraph" };

  const content = [head.value, ...pipe(remaining, Array.drop(1))];
  return {
    ...node,
    content: direction === "start" ? content : pipe(content, Array.reverse),
  };
};

const emptyError = () =>
  new ReintersectDocumentEmptyError({
    ...errorFields("A Reintersect document must contain non-empty content.", []),
  });

export const canonicalizeDocument = Effect.fn("@reintersect/jsx/canonicalizeDocument")(
  (compiled: CompiledNode) => {
    const withoutLeadingEmpty = pipe(
      compiled.node.content ?? [],
      Array.dropWhile(isEmptyParagraph),
    );
    const content = pipe(
      withoutLeadingEmpty,
      Array.reverse,
      Array.dropWhile(isEmptyParagraph),
      Array.reverse,
    );
    const first = pipe(content, Array.head);
    const last = pipe(content, Array.last);
    if (first._tag === "None" || last._tag === "None") return Effect.fail(emptyError());

    const middle = pipe(content, Array.drop(1), Array.dropRight(1));
    const trimmed =
      content.length === 1
        ? [trimParagraphEdge(trimParagraphEdge(first.value, "start"), "end")]
        : [
            trimParagraphEdge(first.value, "start"),
            ...middle,
            trimParagraphEdge(last.value, "end"),
          ];
    return trimmed.length === 1 && trimmed[0] !== undefined && isEmptyParagraph(trimmed[0])
      ? Effect.fail(emptyError())
      : Effect.succeed(makeDocumentInput({ content: trimmed, type: "doc" }));
  },
);
