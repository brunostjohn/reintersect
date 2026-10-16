import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Node, Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
import type { AppReferenceClaims } from "./appReferenceClaims";
import { parseExternalReferenceUrl as parseReferenceTarget } from "@reintersect/effect/schema/externalReferences";
import {
  ExternalReferenceAttrsSchema,
  makeExternalReferenceNode,
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl,
} from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { type EditorState, Plugin } from "@tiptap/pm/state";
import { Option, Schema } from "effect";
import { referenceDetailIdentity } from "#svelte/nodes/externalReference/presentation.ts";
import { appCallTarget, isSharedCallUrl } from "./callReferenceResolve";
import {
  addPendingReference,
  finishPendingReference,
  pendingReferencePlugin,
} from "./pendingReferences";
import { isPublicLinkUrl, resolvePastedLink } from "./publicLinkResolve";

interface PasteExternalReferenceLinksOptions {
  adapter?: ExternalReferenceAdapter;
  appReferences?: AppReferenceClaims;
  urls: boolean;
}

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

interface PastePendingLinkOptions {
  view: EditorView;
  event: ClipboardEvent;
  href: string;
  provider: ExternalReferenceAttrs["provider"];
  resolution: (href: string) => Promise<unknown>;
}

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

const parsePastedIdentifier = (event: ClipboardEvent, text: string) => {
  const pastedAnchor = parsePastedReferenceAnchor(event, text);

  return {
    hasAnchor: pastedAnchor !== undefined,
    reference: undefined,
    target: pastedAnchor ? undefined : parseExternalReferenceIdentifier(text),
    linkHref: undefined,
  };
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

interface PastedLinkHrefOptions {
  readonly event: ClipboardEvent;
  readonly text: string;
  readonly adapter: ExternalReferenceAdapter | undefined;
  readonly urls: boolean;
}

interface PastedAppHrefOptions {
  readonly event: ClipboardEvent;
  readonly text: string;
  readonly appReferences: AppReferenceClaims | undefined;
  readonly urls: boolean;
}

const plainPastedHref = (event: ClipboardEvent, text: string) => {
  const href = text.trim();
  const html = event.clipboardData?.getData("text/html") ?? "";
  const plain =
    html === "" ||
    (typeof DOMParser !== "undefined" &&
      new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() === href);

  return plain && !/\s/u.test(href) ? href : undefined;
};

const pastedLinkHref = ({ event, text, adapter, urls }: PastedLinkHrefOptions) => {
  const href = urls ? plainPastedHref(event, text) : undefined;
  if (!(adapter && href)) return undefined;

  const resolvable =
    isSharedCallUrl(adapter, href) ||
    isPublicLinkUrl(adapter, href) ||
    appCallTarget(adapter, href) !== undefined;

  return resolvable ? href : undefined;
};

const pastedAppHref = ({ event, text, appReferences, urls }: PastedAppHrefOptions) => {
  const href = urls ? plainPastedHref(event, text) : undefined;

  return href && appReferences?.claims(href) ? href : undefined;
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
  addOptions: () => ({ urls: true }),

  addProseMirrorPlugins() {
    const { editor } = this;
    const { adapter, appReferences, urls } = this.options;
    const parsePastedTarget = urls ? parsePastedReferenceTarget : parsePastedIdentifier;

    const finishReference = ({
      original,
      result,
      scope,
      source,
      token,
    }: FinishReferenceOptions) => {
      if (editor.isDestroyed) return;

      const attrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(result);
      const replacement =
        Option.isSome(attrs) && scope === adapter?.scopeKey(attrs.value.provider)
          ? attrs.value
          : undefined;
      const tr = finishPendingReference(editor.view, {
        token,
        apply: (transaction, { from, to, unchanged }) => {
          if (!(replacement && unchanged)) return;

          transaction
            .replaceWith(
              from,
              to,
              transaction.doc.type.schema.nodeFromJSON(makeExternalReferenceNode(replacement)),
            )
            .setMeta("addToHistory", false);
        },
      });

      if (tr?.docChanged && replacement && original.type.name !== "externalReference") {
        adapter?.onReferenceInserted?.({
          provider: replacement.provider,
          source,
          display: "chip",
          url: replacement.url,
        });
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

    const pasteReference = (view: EditorView, event: ClipboardEvent, text: string) => {
      const { hasAnchor, linkHref, reference, target } = parsePastedTarget(event, text);
      if (!(target && (reference || adapter))) return false;

      const original = pastedReferenceNode(view.state.schema, text, reference, linkHref);
      const { from } = view.state.selection;
      const to = from + original.nodeSize;
      const transaction = view.state.tr.replaceSelectionWith(original, false);
      const token =
        adapter && !hasAnchor ? addPendingReference(transaction, { from, to }) : undefined;

      event.preventDefault();
      view.dispatch(transaction);
      if (reference) {
        adapter?.onReferenceInserted?.({
          provider: reference.provider,
          source: "paste_url",
          display: "chip",
          url: reference.url,
        });
      }
      if (!token) return true;

      resolveReference({ linkHref, original, target, token });
      return true;
    };

    const pastePendingLink = ({
      view,
      event,
      href,
      provider,
      resolution,
    }: PastePendingLinkOptions) => {
      const original = pastedReferenceNode(view.state.schema, href, undefined, href);
      const { from } = view.state.selection;
      const transaction = view.state.tr.replaceSelectionWith(original, false);
      const token = addPendingReference(transaction, { from, to: from + original.nodeSize });
      const scope = adapter?.scopeKey(provider);

      event.preventDefault();
      view.dispatch(transaction);
      void resolution(href).then((result) =>
        finishReference({ token, original, scope, source: "paste_url", result }),
      );
      return true;
    };

    const resolveLink = (href: string) => resolvePastedLink(adapter, href);

    return [
      pendingReferencePlugin(),
      new Plugin({
        props: {
          handlePaste(view, event, slice) {
            const hasHtml = Boolean(event.clipboardData?.getData("text/html"));
            if (!canInsertReference(view.state) || hasPastedReferenceTarget(slice, hasHtml))
              return false;

            const text = event.clipboardData?.getData("text/plain") ?? "";
            const linkHref = pastedLinkHref({ event, text, adapter, urls });
            if (linkHref) {
              return pastePendingLink({
                view,
                event,
                href: linkHref,
                provider: "reintersect",
                resolution: resolveLink,
              });
            }
            if (pasteReference(view, event, text)) return true;

            const appHref = pastedAppHref({ event, text, appReferences, urls });
            if (!(appHref && appReferences)) return false;

            return pastePendingLink({
              view,
              event,
              href: appHref,
              provider: "integration",
              resolution: appReferences.claim,
            });
          },
        },
      }),
    ];
  },
});
