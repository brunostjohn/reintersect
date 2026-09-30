import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
import { ReferenceHover } from "#svelte/nodes/externalReference/useReferenceHover.svelte.ts";
import { linkPreviewAttrs } from "./linkPreviewTarget.ts";

const crawlFailed = (details: ExternalReferenceDetails | undefined) =>
  details?.provider === "web" && details.crawlStatus === "failed";

const LINK_PREVIEW_OPEN_MS = 700;

interface UseLinkPreviewOptions {
  appOrigins: () => ReadonlyArray<string>;
  canOpen?: (anchor: HTMLAnchorElement) => boolean;
}

const anchorOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;

export class LinkPreviewController {
  readonly hover = new ReferenceHover();
  readonly #options: UseLinkPreviewOptions;
  #attrs = $state.raw<ExternalReferenceAttrs>();
  #anchor = $state.raw<HTMLAnchorElement | null>(null);
  #reference = $state.raw<ConnectorReference>();
  #due = $state(false);
  #intent = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #pointerAt: { x: number; y: number } | null = null;

  constructor(options: UseLinkPreviewOptions) {
    this.#options = options;

    $effect(() => () => clearTimeout(this.#timer));

    $effect(() => {
      const attrs = this.#attrs;
      if (!attrs) return;

      this.#reference = untrack(() =>
        useConnectorReference(() => attrs, { preview: () => this.hover.open }),
      );
    });

    $effect(() => {
      const anchor = this.#anchor;

      if (!(this.#due && anchor?.isConnected && this.#reference?.status === "ready")) return;
      if (crawlFailed(this.#reference.details)) return;
      if (untrack(() => this.#options.canOpen?.(anchor) === false)) return;

      this.hover.setOpen(true);
    });

    $effect(() => {
      const anchor = this.#anchor;
      if (!(anchor && this.hover.open)) return;

      anchor.setAttribute("data-reference-link", "");
      return () => anchor.removeAttribute("data-reference-link");
    });
  }

  get attrs() {
    return this.#attrs;
  }

  get anchor() {
    return this.#anchor;
  }

  get reference() {
    return this.#reference;
  }

  get intentActive() {
    return this.#intent || this.hover.open;
  }

  #disarm = () => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#due = false;
  };

  #arm = () => {
    if (this.#due || this.#timer !== undefined) return;

    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#due = true;
    }, LINK_PREVIEW_OPEN_MS);
  };

  #select = (anchor: HTMLAnchorElement) => {
    if (anchor === this.#anchor) return true;

    const attrs = linkPreviewAttrs(anchor, this.#options.appOrigins());
    if (!attrs) return false;

    this.close();
    this.#anchor = anchor;
    this.hover.trigger = anchor;
    if (attrs.url !== this.#attrs?.url) this.#attrs = attrs;
    return true;
  };

  #pointerOver = (event: PointerEvent) => {
    const anchor = anchorOf(event.target);
    this.#pointerAt = { x: event.clientX, y: event.clientY };
    if (event.pointerType === "touch" || !anchor || !this.#select(anchor)) return;

    this.#intent = true;

    if (this.hover.open) this.hover.setOpen(true);
  };

  #pointerMove = (event: PointerEvent) => {
    const rested = this.#pointerAt;
    const moved = rested !== null && (event.clientX !== rested.x || event.clientY !== rested.y);
    const anchor = anchorOf(event.target);
    this.#pointerAt = { x: event.clientX, y: event.clientY };
    if (event.pointerType === "touch" || !moved || !anchor || !this.#select(anchor)) return;

    if (this.hover.open) this.hover.setOpen(true);
    else this.#arm();
  };

  #pointerOut = (event: PointerEvent) => {
    const anchor = this.#anchor;

    if (event.pointerType === "touch" || !anchor) return;
    if (!(event.target instanceof Node && anchor.contains(event.target))) return;
    if (event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget)) return;

    this.#intent = false;

    this.#disarm();
    this.hover.pointerLeave(event);
  };

  #focusIn = (event: FocusEvent) => {
    const anchor = anchorOf(event.target);
    const { relatedTarget } = event;

    if (!(anchor && this.#select(anchor))) return;
    this.#intent = true;
    if (relatedTarget instanceof Node && this.hover.card?.contains(relatedTarget)) return;

    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#due = true;
  };

  #focusOut = (event: FocusEvent) => {
    if (!this.#anchor || event.target !== this.#anchor) return;

    this.#intent = false;

    this.#disarm();
    this.hover.blur(event);
  };

  #keyDown = (event: KeyboardEvent) => {
    if (event.target !== this.#anchor) return;

    this.hover.keydown(event);
    if (!this.hover.open) this.#disarm();
  };

  close = () => {
    this.#intent = false;
    this.#disarm();
    this.hover.setOpen(false);
  };

  attach = (root: HTMLElement) => {
    const listeners = [
      on(root, "pointerdown", (event) => {
        const anchor = anchorOf(event.target);
        if (event.button !== 0 || !anchor) return;
        const attrs = linkPreviewAttrs(anchor, this.#options.appOrigins());
        if (attrs?.provider === "reintersect" && this.#select(anchor)) this.#intent = true;
      }),
      on(root, "pointerup", () => {
        this.#intent = false;
      }),
      on(root, "pointercancel", () => {
        this.#intent = false;
      }),
      on(root, "pointerover", this.#pointerOver),
      on(root, "pointermove", this.#pointerMove),
      on(root, "pointerout", this.#pointerOut),
      on(root, "focusin", this.#focusIn),
      on(root, "focusout", this.#focusOut),
      on(root, "keydown", this.#keyDown),
    ];

    return () => {
      for (const remove of listeners) remove();
      this.close();
    };
  };
}

export const useLinkPreview = (options: UseLinkPreviewOptions) =>
  new LinkPreviewController(options);
