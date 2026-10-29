import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import { Array } from "effect";

const COMPOSITION_META = "composition";

export const isYjsTransaction = (transaction: Transaction) =>
  transaction.getMeta(ySyncPluginKey) !== undefined;

export const replacesDocument = (transaction: Transaction, doc: Node) =>
  Array.some(
    transaction.steps,
    (step) => step instanceof ReplaceStep && step.from === 0 && step.to === doc.content.size,
  );

export const isCompositionTransaction = (transaction: Transaction) =>
  transaction.getMeta(COMPOSITION_META) !== undefined;
