import type { ExternalReferenceDetails, ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { Contexts } from "#lib/svelte/index.ts";
import type { ReferencePasteChooseMethod } from "#svelte/editor/suggestions/referencePasteMenu/index.ts";
import type { ReferenceInsertMethod } from "#svelte/nodes/externalReference/index.ts";
import type { PendingClaim } from "./appReferenceClaims";
import type { OpenReferencePaste } from "./referencePasteState";
import {
  type ExternalReferenceAttrs,
  ExternalReferenceAttrsSchema,
  placedReferenceBlockPos,
  type ReferenceDisplay,
  replaceRangeWithReference,
} from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, type Selection, type Transaction } from "@tiptap/pm/state";
import { Option, Schema } from "effect";
import { getExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
import { referenceDetailIdentity } from "#svelte/nodes/externalReference/presentation.ts";
import { appReferenceClaimsOf, pastedClaimOf, settleClaim } from "./appReferenceClaims";
import { PasteExternalReferenceLinks } from "./pasteExternalReferenceLinks";
import {
  addPendingReference,
  finishPendingReference,
  pendingReferencePlugin,
  swapReferenceTitle,
} from "./pendingReferences";
import { resolvePastedLink } from "./publicLinkResolve";
import { createReferencePasteController } from "./referencePasteController.svelte";
import { referencePasteKeyIntent } from "./referencePasteKeys";
import {
  CLOSE_REFERENCE_PASTE,
  canOpenReferencePaste,
  hasLeftReferencePaste,
  referencePasteKey,
  referencePasteState,
} from "./referencePasteState";
import { parseReferencePaste } from "./referencePasteTarget";

interface PasteReferenceMenuOptions {
  contexts: Contexts;
}

interface DeferredChoice {
  display: Exclude<ReferenceDisplay, "link">;
  method: ReferenceInsertMethod;
}

interface DeferredPlacement extends DeferredChoice {
  target: ExternalReferenceTarget | undefined;
}

interface LandReferenceOptions extends DeferredChoice {
  open: OpenReferencePaste;
  attrs: ExternalReferenceAttrs;
}

interface ReportOptions {
  provider: ExternalReferenceAttrs["provider"];
  display: ReferenceDisplay;
  method: ReferenceInsertMethod;
  url: string;
}

interface ResolveTitleOptions {
  token: symbol;
  attrs: ExternalReferenceAttrs;
  target: ExternalReferenceTarget;
}

interface TrackTitleOptions {
  attrs: ExternalReferenceAttrs;
  display: Exclude<ReferenceDisplay, "link">;
  from: number;
  target: ExternalReferenceTarget | undefined;
}

const MENU_PICK_METHODS: ReadonlySet<ReferenceInsertMethod> = new Set(["keyboard", "pointer"]);

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const preferredDisplay = (blockFirst: boolean, { $from }: Selection): ReferenceDisplay =>
  blockFirst && $from.depth === 1 && $from.parent.content.size === 0 ? "block" : "chip";

const resolvedAttrsOf = (details: ExternalReferenceDetails) =>
  Option.getOrUndefined(
    decodeAttrs({ provider: details.provider, ...referenceDetailIdentity(details) }),
  );

export const PasteReferenceMenu = Extension.create<PasteReferenceMenuOptions>({
  name: "pasteReferenceMenu",
  priority: 1090,
  addOptions: () => ({ contexts: new Map() }),

  addProseMirrorPlugins() {
    const { editor } = this;
    const { contexts } = this.options;
    const adapter = getExternalReferenceAdapter(contexts);
    const appReferences = appReferenceClaimsOf(contexts);
    const deferred = new Map<symbol, DeferredPlacement>();
    const session = { reported: true };
    const sharesPendingPlugin = editor.extensionManager.extensions.some(
      ({ name }) => name === PasteExternalReferenceLinks.name,
    );

    const report = ({ provider, display, method, url }: ReportOptions) => {
      session.reported = true;
      adapter?.onReferenceInserted?.({ provider, source: "paste_url", display, method, url });
    };

    const providerOf = (open: OpenReferencePaste) =>
      open.attrs?.provider ?? open.target?.provider ?? "reintersect";

    const dismiss = (method: ReferenceInsertMethod) => {
      const { view } = editor;
      const open = referencePasteKey.getState(view.state);
      if (!open) return;

      report({ provider: providerOf(open), display: "link", method, url: open.href });
      view.dispatch(view.state.tr.setMeta(referencePasteKey, CLOSE_REFERENCE_PASTE));
    };

    const resolveTitle = ({ token, attrs, target }: ResolveTitleOptions) => {
      if (!adapter) return;

      const scope = adapter.scopeKey(attrs.provider);
      const finish = (title?: string) => {
        if (editor.isDestroyed) return;

        const swapped =
          title && scope === adapter.scopeKey(attrs.provider)
            ? decodeAttrs({ ...attrs, title })
            : Option.none();
        if (Option.isNone(swapped)) {
          finishPendingReference(editor.view, { token });
          return;
        }

        swapReferenceTitle(editor.view, { token, attrs: swapped.value });
      };

      void adapter.resolve(target).then(
        (details) => finish(referenceDetailIdentity(details).title),
        () => finish(),
      );
    };

    const trackTitle = (tr: Transaction, { attrs, display, from, target }: TrackTitleOptions) => {
      if (!(target && adapter && attrs.title === null)) return undefined;

      const at = display === "block" ? (placedReferenceBlockPos(tr) ?? from) : from;

      return addPendingReference(tr, { from: at, to: at + (tr.doc.nodeAt(at)?.nodeSize ?? 1) });
    };

    const land = ({ attrs, display, method, open }: LandReferenceOptions) => {
      const { view } = editor;
      const { from, to, target } = open;
      const { selection } = view.state;
      const tr = replaceRangeWithReference(closeHistory(view.state.tr), {
        from,
        to,
        attrs,
        display,
      });
      const token = trackTitle(tr, { attrs, display, from, target });

      if (hasLeftReferencePaste(open, view.state)) {
        tr.setSelection(selection.map(tr.doc, tr.mapping));
      }
      report({ provider: attrs.provider, display, method, url: attrs.url });
      view.dispatch(tr.setMeta(referencePasteKey, CLOSE_REFERENCE_PASTE));
      if (token && target) resolveTitle({ token, attrs, target });
    };

    const refocusAfter = (method: ReferenceInsertMethod) => {
      if (MENU_PICK_METHODS.has(method)) editor.commands.focus();
    };

    const choose = (display: ReferenceDisplay, method: ReferenceInsertMethod) => {
      const { view } = editor;
      const open = referencePasteKey.getState(view.state);
      if (!open) return;

      if (display !== "link" && open.attrs) {
        land({ attrs: open.attrs, display, method, open });
        refocusAfter(method);
        return;
      }

      if (display === "link") {
        report({ provider: providerOf(open), display: "link", method, url: open.href });
      }
      if (display !== "link" && open.pendingToken) {
        session.reported = true;
        deferred.set(open.pendingToken, { display, method, target: open.target });
      }

      view.dispatch(view.state.tr.setMeta(referencePasteKey, CLOSE_REFERENCE_PASTE));
      refocusAfter(method);
    };

    const settle = (token: symbol, attrs: ExternalReferenceAttrs | undefined) => {
      if (editor.isDestroyed) return;

      const choice = deferred.get(token);
      const { view } = editor;
      const open = referencePasteKey.getState(view.state);
      const { selection } = view.state;
      const placed: { titleToken?: symbol } = {};

      deferred.delete(token);
      const tr = finishPendingReference(view, {
        token,
        apply: (transaction, { from, to, unchanged }) => {
          if (!attrs && open?.pendingToken === token && open.target === undefined) {
            session.reported = true;
            transaction.setMeta(referencePasteKey, CLOSE_REFERENCE_PASTE);
          }
          if (!(attrs && unchanged)) return;

          if (choice) {
            replaceRangeWithReference(transaction, { from, to, attrs, display: choice.display })
              .setSelection(selection.map(transaction.doc, transaction.mapping))
              .setMeta("addToHistory", false);
            placed.titleToken = trackTitle(transaction, {
              attrs,
              from,
              display: choice.display,
              target: choice.target,
            });
            return;
          }

          if (open?.pendingToken === token) {
            transaction.setMeta(referencePasteKey, {
              action: "open",
              open: { ...open, attrs, pendingToken: undefined },
            });
          }
        },
      });

      if (tr?.docChanged && attrs && choice) {
        report({ provider: attrs.provider, ...choice, url: attrs.url });
      }
      if (placed.titleToken && attrs && choice?.target) {
        resolveTitle({ token: placed.titleToken, attrs, target: choice.target });
      }
    };

    const resolvePendingShare = (token: symbol, href: string) => {
      const scope = adapter?.scopeKey("reintersect");

      void resolvePastedLink(adapter, href).then((attrs) =>
        settle(token, scope === adapter?.scopeKey("reintersect") ? attrs : undefined),
      );
    };

    const resolvePending = (token: symbol, target: ExternalReferenceTarget) => {
      if (!adapter) return;

      const scope = adapter.scopeKey(target.provider);
      const inScope = (attrs: ExternalReferenceAttrs | undefined) =>
        attrs && scope === adapter.scopeKey(attrs.provider) ? attrs : undefined;

      void adapter.resolve(target).then(
        (details) => settle(token, inScope(resolvedAttrsOf(details))),
        () => settle(token, undefined),
      );
    };

    const resolveOpened = (
      { href, pendingToken, target }: OpenReferencePaste,
      claim: PendingClaim | undefined,
    ) => {
      if (!pendingToken) return;
      if (claim) {
        settleClaim({
          href,
          claim,
          scopeKey: () => adapter?.scopeKey("integration"),
          settle: (attrs) => settle(pendingToken, attrs),
        });
        return;
      }
      if (target) resolvePending(pendingToken, target);
      else resolvePendingShare(pendingToken, href);
    };

    const controller = createReferencePasteController({
      contexts,
      editor,
      onChoose: choose,
      onDismiss: () => dismiss("escape"),
    });

    const settleLeft = (method: ReferencePasteChooseMethod) => {
      if (editor.isDestroyed) return;

      const { view } = editor;
      const open = referencePasteKey.getState(view.state);
      if (!open || view.composing || !hasLeftReferencePaste(open, view.state)) return;

      controller.chooseHighlighted(method);
    };

    return [
      ...(sharesPendingPlugin ? [] : [pendingReferencePlugin()]),
      new Plugin<OpenReferencePaste | null>({
        key: referencePasteKey,
        state: referencePasteState,
        props: {
          handleKeyDown(view, event) {
            if (!referencePasteKey.getState(view.state)) return false;

            if (controller.handleKeyDown(event)) {
              event.stopPropagation();
              return true;
            }

            const intent = referencePasteKeyIntent(event);

            if (intent === "keep") dismiss("typed_through");
            if (intent === "leave") controller.chooseHighlighted("away");
            return false;
          },
          handleDOMEvents: {
            compositionend: (view) => {
              if (referencePasteKey.getState(view.state)) setTimeout(() => settleLeft("typing"));
              return false;
            },
            paste: () => {
              controller.chooseHighlighted("away");
              return false;
            },
          },
          handlePaste(view, event) {
            const { schema, selection, storedMarks } = view.state;
            const { $from, from } = selection;
            const linkType = schema.marks.link;
            if (!(linkType && canOpenReferencePaste(view.state))) return false;

            const paste = parseReferencePaste(event, {
              appOrigins: adapter?.appOrigins ?? [],
              parseAppUrl: adapter?.parseAppUrl,
              shareOrigins: adapter?.resolveCallShare ? (adapter.shareOrigins ?? []) : undefined,
              publicLinkOrigins: adapter?.resolvePublicLinkShare
                ? (adapter.shareOrigins ?? [])
                : undefined,
            });
            if (!(paste && (paste.attrs || adapter))) return false;

            const { href } = paste;
            const { attrs, claim } = pastedClaimOf(appReferences, paste);
            const to = from + href.length;
            const tr = closeHistory(view.state.tr)
              .insertText(href, from)
              .addMark(from, to, linkType.create({ href }))
              .setStoredMarks(
                (storedMarks ?? $from.marks()).filter((mark) => mark.type !== linkType),
              );
            const open: OpenReferencePaste = {
              href,
              attrs,
              target: paste.target,
              from,
              to,
              pendingToken: attrs ? undefined : addPendingReference(tr, { from, to }),
              preferred: preferredDisplay(paste.call || paste.embed, selection),
            };

            tr.setMeta(referencePasteKey, { action: "open", open });
            session.reported = false;
            event.preventDefault();
            view.dispatch(tr);
            resolveOpened(open, claim);
            return true;
          },
        },
        view: () => ({
          update: (view, previousState) => {
            const previous = referencePasteKey.getState(previousState);

            controller.update(view, previousState);
            settleLeft(view.state.doc === previousState.doc ? "away" : "typing");
            if (!previous || referencePasteKey.getState(view.state) || session.reported) return;

            report({
              provider: providerOf(previous),
              display: "link",
              method: "outside",
              url: previous.href,
            });
          },
          destroy: controller.destroy,
        }),
      }),
    ];
  },
});
