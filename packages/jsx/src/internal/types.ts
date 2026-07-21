import type { Effect } from "effect";
import type { InternalElement } from "@/ast";
import type { ReintersectDocumentRenderError } from "@/internal/errors";
import type { ReintersectChild, ReintersectDocumentInput } from "@/types";

export type ErrorPath = ReadonlyArray<string | number>;
export type CompiledCategory = "block" | "document" | "inline" | "listItem";

export interface ReintersectDocumentMark {
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly type: string;
}

export interface ReintersectDocumentNode {
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: ReadonlyArray<ReintersectDocumentNode>;
  readonly marks?: ReadonlyArray<ReintersectDocumentMark>;
  readonly text?: string;
  readonly type: string;
}

export interface CompiledNode {
  readonly category: CompiledCategory;
  readonly name: string;
  readonly node: ReintersectDocumentNode;
  readonly path: ErrorPath;
}

export interface RenderState {
  readonly activeContainers: ReadonlyArray<object>;
  readonly strict: boolean;
}

export interface ParagraphInferenceState {
  readonly inline: ReadonlyArray<CompiledNode>;
  readonly output: ReadonlyArray<CompiledNode>;
}

export interface EmojiTextState {
  readonly cursor: number;
  readonly nodes: ReadonlyArray<CompiledNode>;
}

export interface NormalizedEmojiMatch {
  readonly character: string;
  readonly index: number;
  readonly name: string;
}

export type CompileElement = (
  element: InternalElement,
  state: RenderState,
  path: ErrorPath,
) => Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentRenderError>;

export type CompileChildren = (
  children: ReadonlyArray<ReintersectChild>,
  state: RenderState,
  path: ErrorPath,
) => Effect.Effect<ReadonlyArray<CompiledNode>, ReintersectDocumentRenderError>;

export interface CompileNodeOptions {
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly category: CompiledCategory;
  readonly children?: ReadonlyArray<CompiledNode>;
  readonly path: ErrorPath;
  readonly type: string;
}

export interface CompileContainerOptions {
  readonly allowed: ReadonlyArray<CompiledCategory>;
  readonly category: CompiledCategory;
  readonly compileChildren: CompileChildren;
  readonly element: InternalElement;
  readonly path: ErrorPath;
  readonly requireChildren?: boolean;
  readonly state: RenderState;
}

export type EnsureChildrenOptions = Omit<CompileContainerOptions, "category">;

export const makeDocumentInput = (node: ReintersectDocumentNode) =>
  node as unknown as ReintersectDocumentInput;

export const inspectReintersectDocumentInput = (input: ReintersectDocumentInput) =>
  input as unknown as ReintersectDocumentNode;
