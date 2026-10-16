import type { Editor, JSONContent, Range } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import type { IntegrationReferencePlacement, IntegrationSlashKind } from "./types.ts";
import { makeExternalReferenceNode, makeReferenceBlockNode } from "@reintersect/tiptap/isomorphic";
import { exitSuggestion } from "@tiptap/suggestion";
import { Option } from "effect";
import { appReferenceAttrsOf } from "#svelte/editor/editorExtensions/appReferenceClaims.ts";

interface InsertWhenReadyOptions {
  readonly editor: Editor;
  readonly range: Range;
  readonly content: Promise<ReadonlyArray<JSONContent> | undefined>;
}

export const insertWhenReady = ({ editor, range, content }: InsertWhenReadyOptions) => {
  const typed = { from: range.from, to: range.to };
  const follow = ({ transaction }: { readonly transaction: Transaction }) => {
    typed.from = transaction.mapping.map(typed.from);
    typed.to = Math.max(typed.from, transaction.mapping.map(typed.to, -1));
  };
  const place = (nodes: ReadonlyArray<JSONContent> | undefined) => {
    if (nodes === undefined || nodes.length === 0 || editor.isDestroyed) return;

    const to = Math.min(typed.to, editor.state.doc.content.size);
    const from = Math.min(typed.from, to);

    editor
      .chain()
      .deleteRange({ from, to })
      .insertContentAt(from, [...nodes])
      .run();
  };

  editor.commands.focus();
  exitSuggestion(editor.view);
  editor.on("transaction", follow);

  return content.then(place, () => undefined).finally(() => editor.off("transaction", follow));
};

interface ReferenceNodesOptions {
  readonly editor: Editor;
  readonly kind: IntegrationSlashKind;
  readonly placement: IntegrationReferencePlacement;
}

export const integrationReferenceNodes = ({ editor, kind, placement }: ReferenceNodesOptions) =>
  Option.match(appReferenceAttrsOf(placement), {
    onNone: (): ReadonlyArray<JSONContent> => [],
    onSome: (decoded): ReadonlyArray<JSONContent> =>
      kind.hasBlock && editor.schema.nodes.referenceBlock
        ? [makeReferenceBlockNode(decoded)]
        : [makeExternalReferenceNode(decoded), { type: "text", text: " " }],
  });
