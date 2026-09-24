import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Node, Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
import { parseExternalReferenceUrl as parseReferenceTarget } from "@reintersect/effect/schema/externalReferences";
import {
  ExternalReferenceAttrsSchema,
  makeExternalReferenceNode,
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl,
} from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Option, Schema } from "effect";
import { referenceDetailIdentity } from "#svelte/nodes/externalReference/presentation.ts";

interface PasteExternalReferenceLinksOptions {
  adapter?: ExternalReferenceAdapter;
}

type PendingReferenceMeta =
  | { action: "add"; from: number; to: number; token: symbol }
  | { action: "remove"; token: symbol };

type PastedReferenceSource = "paste_url" | "paste_identifier";

type PastedReferenceTarget = NonNullable<ReturnType<typeof parsePastedReferenceTarget>["target"]>;

interface FinishReferenceOptions {
  token: symbol;
  original: Node;
  scope: string | undefined;
  source: PastedReferenceSource;
  result?: unknown;
}

interface ResolveReferenceOptions {
  token: symbol;
  original: Node;
  target: PastedReferenceTarget;
  linkHref: string | undefined;
}

const pendingReferenceKey = new PluginKey<DecorationSet>("pendingExternalReferences");

const hasPastedReferenceTarget = (slice: Slice, preserveLinks: boolean) => {
  const hasTarget = (node: Node): boolean =>
    node.type.name === "externalReference" ||
    (preserveLinks && node.marks.some((mark) => mark.type.name === "link")) ||
    node.content.content.some(hasTarget);

  return slice.content.content.some(hasTarget);
};

const parsePastedReferenceAnchor = (event: ClipboardEvent, text: string) => {
  const html = event.clipboardData?.getData("text/html") ?? "";
  if (!html || typeof DOMParser === "undefined") return;

  const { body } = new DOMParser().parseFromString(html, "text/html");
  const anchors = body.querySelectorAll<HTMLAnchorElement>("a[href]");
  if (anchors.length === 0) return;

  const anchor = anchors.length === 1 ? anchors.item(0) : null;
  if (!anchor || anchor.textContent !== text || body.textContent !== text) {
    return { hasAnchor: true };
  }

  return { hasAnchor: true, reference: parseExternalReferenceUrl(anchor.href) };
};

const parsePastedReferenceTarget = (event: ClipboardEvent, text: string) => {
  const pastedAnchor = parsePastedReferenceAnchor(event, text);
  if (pastedAnchor)
    return {
      ...pastedAnchor,
      target: pastedAnchor.reference ? parseReferenceTarget(pastedAnchor.reference.url) : undefined,
    };

  const reference = parseExternalReferenceUrl(text);
  if (reference) {
    return { hasAnchor: false, reference, target: parseReferenceTarget(reference.url) };
  }

  const addressed = parseReferenceTarget(text);

  return addressed
    ? { hasAnchor: false, reference: undefined, target: addressed, linkHref: addressed.url }
    : { hasAnchor: false, reference: undefined, target: parseExternalReferenceIdentifier(text) };
};

const pastedReferenceNode = (
  schema: ProseMirrorSchema,
  text: string,
  reference: ExternalReferenceAttrs | undefined,
  linkHref: string | undefined,
) => {
  if (reference) return schema.nodeFromJSON(makeExternalReferenceNode(reference));

  const linkMark = linkHref === undefined ? undefined : schema.marks.link;

  return schema.text(text, linkMark ? [linkMark.create({ href: linkHref })] : undefined);
};

const canInsertReference = (state: EditorState) => {
  const { selection, schema, storedMarks } = state;
  const type = schema.nodes.externalReference;

  return Boolean(
    selection.empty &&
      type &&
      !selection.$from.parent.type.spec.code &&
      !(storedMarks ?? selection.$from.marks()).some((mark) => mark.type.spec.code) &&
      selection.$from.parent.type.contentMatch.matchType(type),
  );
};

export const PasteExternalReferenceLinks = Extension.create<PasteExternalReferenceLinksOptions>({
  name: "pasteExternalReferenceLinks",
  priority: 1110,
  addOptions: () => ({}),

  addProseMirrorPlugins() {
    const { editor } = this;
    const { adapter } = this.options;

    const finishReference = ({
      original,
      result,
      scope,
      source,
      token,
    }: FinishReferenceOptions) => {
      if (editor.isDestroyed) return;

      const { view } = editor;
      const pending = pendingReferenceKey
        .getState(view.state)
        ?.find(undefined, undefined, (spec) => spec.token === token)[0];
      if (!pending) return;

      const tr = view.state.tr.setMeta(pendingReferenceKey, { action: "remove", token });
      const { content } = view.state.doc.slice(pending.from, pending.to);
      const attrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(result);
      const replacement =
        Option.isSome(attrs) &&
        scope === adapter?.scopeKey(attrs.value.provider) &&
        content.childCount === 1 &&
        content.firstChild?.eq(original)
          ? attrs.value
          : undefined;

      if (replacement) {
        tr.replaceWith(
          pending.from,
          pending.to,
          view.state.schema.nodeFromJSON(makeExternalReferenceNode(replacement)),
        ).setMeta("addToHistory", false);
      }
      view.dispatch(tr);
      if (tr.docChanged && replacement && original.type.name !== "externalReference") {
        adapter?.onReferenceInserted?.({ provider: replacement.provider, source });
      }
    };

    const resolveReference = ({ linkHref, original, target, token }: ResolveReferenceOptions) => {
      if (!adapter) return;

      const scope = adapter.scopeKey(target.provider);
      const source: PastedReferenceSource =
        linkHref === undefined ? "paste_identifier" : "paste_url";

      void adapter.resolve(target).then(
        (details) =>
          finishReference({
            token,
            original,
            scope,
            source,
            result: { provider: details.provider, ...referenceDetailIdentity(details) },
          }),
        () => finishReference({ token, original, scope, source }),
      );
    };

    return [
      new Plugin<DecorationSet>({
        key: pendingReferenceKey,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, decorations) {
            const mapped = decorations.map(transaction.mapping, transaction.doc);
            const meta = transaction.getMeta(pendingReferenceKey) as
              | PendingReferenceMeta
              | undefined;
            if (!meta) return mapped;
            if (meta.action === "remove") {
              return mapped.remove(
                mapped.find(undefined, undefined, (spec) => spec.token === meta.token),
              );
            }

            return mapped.add(transaction.doc, [
              Decoration.inline(meta.from, meta.to, {}, { token: meta.token }),
            ]);
          },
        },
        props: {
          handlePaste(view, event, slice) {
            const { selection, schema } = view.state;
            const hasHtml = Boolean(event.clipboardData?.getData("text/html"));
            if (!canInsertReference(view.state) || hasPastedReferenceTarget(slice, hasHtml))
              return false;

            const text = event.clipboardData?.getData("text/plain") ?? "";
            const { hasAnchor, linkHref, reference, target } = parsePastedReferenceTarget(
              event,
              text,
            );
            if (!(target && (reference || adapter))) return false;

            const original = pastedReferenceNode(schema, text, reference, linkHref);
            const token = Symbol();
            const { from } = selection;
            const to = from + original.nodeSize;
            const transaction = view.state.tr.replaceSelectionWith(original, false);
            const resolving = adapter && !hasAnchor;
            if (resolving)
              transaction.setMeta(pendingReferenceKey, { action: "add", from, to, token });

            event.preventDefault();
            view.dispatch(transaction);
            if (reference) {
              adapter?.onReferenceInserted?.({ provider: reference.provider, source: "paste_url" });
            }
            if (!resolving) return true;

            resolveReference({ linkHref, original, target, token });
            return true;
          },
        },
      }),
    ];
  },
});
