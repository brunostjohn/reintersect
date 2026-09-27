# 001 — Open the document lightbox from agent-chat tiles with a settle, not the corner morph

- **Status**: DONE (executed at acd22dabe; the WAAPI open start is deferred by setTimeout(0) + requestAnimationFrame to land on PhotoSwipe's fade frame, durations come from PhotoSwipe's options with `false` treated as 0)
- **Commit**: acd22dabe
- **Severity**: HIGH
- **Category**: Physicality & origin
- **Estimated scope**: 7 files in `packages/ui` (types, context, viewer options, viewer, one new module, two cards) plus two test files; no markup changes

## Problem

Agent-chat attachments now render as compact 224×64 tiles (`packages/ui/src/lib/components/ui/file-preview/cards/DocumentCard.svelte:66-125`, `variant === "tile"`). They register with the shared gallery through the same attachment as the big post cards, so opening a PDF or presentation from a tile runs the post card's motion: PhotoSwipe's `zoom` open plus the corner-window morph (`packages/ui/src/lib/components/ui/image-gallery/cornerMorph.ts`, `cornerWindow.ts`).

That morph was designed for a card whose snapshot already looks like the page: the page grows out of the card and the corners un-round. From a tile the origin element is the tile's 224×64 button (documents resolve `thumbnailFor` to `image.element`, `createGalleryViewer.svelte.ts:126-131`), so a wide strip of muted background morphs into a portrait page: the aspect flips mid-flight, the 36px thumbnail is upscaled about 20×, and the tile text smears across the first frames. Bruno: "the one from post blocks just doesnt work" for these tiles. Every agent attachment open goes through this, so it is a feel-breaking, high-frequency path.

Current wiring:

```ts
// packages/ui/src/lib/components/ui/image-gallery/viewerOptions.ts:52-56 — current
    showHideAnimationType: "zoom",
    showAnimationDuration: 280,
    hideAnimationDuration: 220,
    zoomAnimationDuration: 250,
    easing: GALLERY_EASING,
```

```ts
// packages/ui/src/lib/components/ui/image-gallery/types.ts:45-56 — current
export interface GalleryAttachmentOptions {
  openOnClick?: boolean | (() => boolean);
}

export interface GalleryRequest {
  key: string;
  opener: HTMLElement;
  keyboard: boolean;
  source: ImageGallerySource;
  scope: string;
  onfailure?: (reason: "viewer_load") => void;
}
```

```ts
// packages/ui/src/lib/components/ui/file-preview/documentGalleryAttachment.svelte.ts:15-19 — current
export const documentGalleryAttachment = <Meta>({
  gallery,
  pages,
  meta,
}: DocumentGalleryAttachmentOptions<Meta>) => gallery.attachDocument(() => pages.items(meta));
```

```svelte
<!-- packages/ui/src/lib/components/ui/file-preview/cards/PdfCard.svelte:110-118 — current -->
  const galleryAttachment = $derived(
    gallery && live
      ? documentGalleryAttachment({
          gallery,
          pages: documentPages,
          meta: galleryMeta,
        })
      : undefined,
  );
```

## Target

A tile-originated session does not morph. It fades in while settling from `scale(0.96)` to `scale(1)` with the transform origin at the tile's centre, so the page still "comes from" the tile without pretending the tile was the page. Closing is the reverse and faster. Post and DM cards (`variant === "card"`) keep the corner morph exactly as today.

Exact values (from the animation audit catalog; do not approximate):

| Phase | PhotoSwipe | Settle transform on `pswp.scrollWrap` | Duration | Easing |
| --- | --- | --- | --- | --- |
| Open | `showHideAnimationType: "fade"` (PhotoSwipe fades the root) | `scale(0.96)` → `scale(1)`, `transform-origin` = tile centre in `pswp.element` coordinates | 240 ms | `cubic-bezier(0.23, 1, 0.32, 1)` |
| Close | fade | current → `scale(0.97)` | 180 ms | `cubic-bezier(0.23, 1, 0.32, 1)` |
| Reduced motion | fade only (`softenReducedMotion` already turns PhotoSwipe's forced `"none"` into a 150 ms fade) | no scale, no transform-origin change | 150 ms | unchanged |

The easing is the same curve as the existing `--image-gallery-ease` token in `gallery.css:2` (`cubic-bezier(0.23, 1, 0.32, 1)`); expose it once from `viewerOptions.ts` as `GALLERY_SETTLE_EASING` and use it for both PhotoSwipe's fade (`easing` option) and the scale on settle sessions. Zoom sessions keep `GALLERY_EASING`.

Origin: `x = clamp(openerRect.left + openerRect.width / 2 - rootRect.left, 0, rootRect.width)`, same for `y`, written as `transform-origin: ${x}px ${y}px` on `pswp.scrollWrap`.

Interruptibility: use WAAPI with a single final keyframe so a close that interrupts an open continues from the current scale:

```ts
// target — settleMotion.ts
scrollWrap.style.transform = "scale(0.96)";
const opening = scrollWrap.animate([{ transform: "scale(1)" }], {
  duration: pswp.options.showAnimationDuration,
  easing: GALLERY_SETTLE_EASING,
  fill: "forwards",
});
```

Compositor hygiene (repo rule, see `waapi-compositor-traps` in the team memory): a `fill: "forwards"` animation must not be left holding after the open completes. On `openingAnimationEnd`, cancel the open animation and clear `scrollWrap.style.transform` (keep `transform-origin`). The close animation may hold until `destroy`, which cancels everything and clears both inline properties.

## Repo conventions to follow

- PhotoSwipe bindings are small modules that take `{ pswp, ... }` and subscribe with `pswp.on(...)`; exemplar: `packages/ui/src/lib/components/ui/image-gallery/lightboxAttribute.ts` (`bindLightboxAttribute`) and `cornerMorph.ts` (`bindCornerMorph`, with a `track(cleanup)` set cleared on `destroy`).
- The viewer wires bindings in `createGalleryViewer.svelte.ts:143-160` right after `softenReducedMotion(pswp)`.
- Options flow: `GalleryAttachmentOptions` → registration (`context.svelte.ts` `attach`/`attachDocument`) → `GalleryRequest` (`context.svelte.ts` `open()` at line 204 and `openDocument()` at line 241) → `createGalleryViewer` (`galleryOptions({...})`).
- Tests use a real `PhotoSwipe` instance with `showHideAnimationType: "fade"` and fake timers; exemplar: `packages/ui/src/lib/components/ui/image-gallery/photoswipeLifecycle.test.ts:22-36` (`createViewer`). jsdom has no WAAPI: stub `Element.prototype.animate` with `vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }))` inside the test.
- No prose comments in source; `const` only; one-segment relative imports (`./settleMotion.ts`); tokens in `SCREAMING_SNAKE_CASE`.

## Steps

1. `packages/ui/src/lib/components/ui/image-gallery/types.ts`: add `export type GalleryMotion = "zoom" | "settle";`, add `motion?: GalleryMotion;` to `GalleryAttachmentOptions`, and add `motion?: GalleryMotion;` to `GalleryRequest`. Export the type from `index.ts` next to the other type exports.
2. `packages/ui/src/lib/components/ui/image-gallery/context.svelte.ts`: store `motion` on both registration shapes (`RegisteredGalleryImage`, `RegisteredGalleryDocument`; read `options.motion` in `attach` and `attachDocument`, default `"zoom"`), and copy it into the request in `open()` (`motion: registration.motion`) and in `openDocument()` (the found item must carry `motion`; add it to the items produced by `registrationItems` the same way `scope` is added, and type it on `GalleryItem` as `motion: GalleryMotion`).
3. `packages/ui/src/lib/components/ui/image-gallery/viewerOptions.ts`: add `export const GALLERY_SETTLE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";`, add `motion: GalleryMotion` to `GalleryOptionsInput`, and derive:
   ```ts
   showHideAnimationType: motion === "settle" ? "fade" : "zoom",
   showAnimationDuration: motion === "settle" ? 240 : 280,
   hideAnimationDuration: motion === "settle" ? 180 : 220,
   zoomAnimationDuration: 250,
   easing: motion === "settle" ? GALLERY_SETTLE_EASING : GALLERY_EASING,
   ```
   Keep `softenReducedMotion` as is.
4. New `packages/ui/src/lib/components/ui/image-gallery/settleMotion.ts` exporting `bindSettleMotion({ pswp, opener }: { pswp: PhotoSwipe; opener: HTMLElement })`:
   - Return immediately when `window.matchMedia("(prefers-reduced-motion: reduce)").matches` or when `pswp.scrollWrap` is undefined.
   - On `openingAnimationStart`: compute the origin from `opener.getBoundingClientRect()` and `pswp.element.getBoundingClientRect()` with the clamp above, set `scrollWrap.style.transformOrigin`, set `scrollWrap.style.transform = "scale(0.96)"`, start the open animation (single keyframe `scale(1)`, `duration: pswp.options.showAnimationDuration`, `easing: GALLERY_SETTLE_EASING`, `fill: "forwards"`), and keep the handle.
   - On `openingAnimationEnd`: cancel the handle and clear `scrollWrap.style.transform`.
   - On `closingAnimationStart`: cancel any handle, start the close animation (single keyframe `scale(0.97)`, `duration: pswp.options.hideAnimationDuration`, same easing, `fill: "forwards"`), keep the handle.
   - On `destroy`: cancel the handle, clear `transform` and `transformOrigin`.
   Track cleanups in a `Set` the way `cornerMorph.ts` does.
5. `packages/ui/src/lib/components/ui/image-gallery/createGalleryViewer.svelte.ts`: pass `motion: untrack(() => request.motion ?? "zoom")` into `galleryOptions({...})`, and after `softenReducedMotion(pswp);` add `if (request.motion === "settle") bindSettleMotion({ pswp, opener: request.opener });`. Leave `bindCornerMorph` in place (it already does nothing when the animation type is not `zoom`).
6. `packages/ui/src/lib/components/ui/file-preview/documentGalleryAttachment.svelte.ts`: add an optional `options?: GalleryAttachmentOptions` field to `DocumentGalleryAttachmentOptions` and pass it through: `gallery.attachDocument(() => pages.items(meta), options)`.
7. `packages/ui/src/lib/components/ui/file-preview/cards/PdfCard.svelte:110-118` and `packages/ui/src/lib/components/ui/file-preview/cards/PresentationCard.svelte:60-68`: pass `options: { motion: variant === "tile" ? "settle" : "zoom" }` to `documentGalleryAttachment`. Both cards already receive `variant` (default `"card"`); `IworkCard` forwards `variant` to its nested `PdfCard`, so it is covered without edits.
8. Tests:
   - New `packages/ui/src/lib/components/ui/image-gallery/settleMotion.test.ts`: with a real `PhotoSwipe` (`showHideAnimationType: "fade"`, durations 240/180, one `html` slide, `init()` after binding) and a stubbed `Element.prototype.animate`, assert (a) the origin string equals the opener's centre relative to the root, (b) the open call uses keyframe `scale(1)`, duration 240 and easing `cubic-bezier(0.23, 1, 0.32, 1)`, (c) after `openingAnimationEnd` the open handle was cancelled and `style.transform` is empty, (d) `close()` animates to `scale(0.97)` over 180, (e) with `matchMedia` mocked to reduced motion nothing is animated, (f) `destroy()` cancels and clears both inline properties.
   - `packages/ui/src/lib/components/ui/image-gallery/context.test.ts`: a document attached with `{ motion: "settle" }` yields a request with `motion: "settle"` from both a click and `openDocument`; a default attachment yields `"zoom"`.

## Boundaries

- Do NOT touch `cornerMorph.ts`, `cornerWindow.ts`, `slideContent.ts`, `gallery.css`, or any tiptap or dashboard file: post and DM cards must keep the corner morph byte for byte.
- Do NOT change the tile or card markup in `DocumentCard.svelte`.
- Do NOT add dependencies or new CSS tokens; the curve already exists as `--image-gallery-ease`.
- If a step does not match the code you find (drift since `acd22dabe`), STOP and report instead of improvising.

## Verification

- **Mechanical**: `cd /Users/brunostjohn/Development/Projects/rei-pdf-and-text-files/packages/ui && ./node_modules/.bin/vitest run src/lib/components/ui/image-gallery src/lib/components/ui/file-preview` passes; `cd /Users/brunostjohn/Development/Projects/rei-pdf-and-text-files && ./node_modules/.bin/biome check <touched files>` and `node scripts/check-whitespace.mjs <touched files>` are clean. The orchestrator runs the package typecheck.
- **Feel check** (orchestrator, worktree stack, agent conversation `/agents/cclpndiel2whhwzsrenqjyog`, tile "sample.pdf"): open the tile with DevTools Animations at 10%; the page fades in while growing from 0.96 with the growth centred on the tile, no corner rounding, no strip-to-page morph; press Escape mid-open and confirm the close continues from the current scale; close from settled state takes visibly less time than the open; toggle `prefers-reduced-motion: reduce` and confirm a plain fade; open a PDF card in a post and confirm the corner morph is unchanged.
- **Done when**: tile sessions never run the corner morph, the settle values above are the ones in code, both new tests pass, and the post card behaviour is unchanged.
