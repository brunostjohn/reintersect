import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import type { CallRoomView } from "$lib/components/calls/room/types";
import type { CallElsewhere, CallPopOutMode } from "./types";
import { mount, unmount } from "svelte";
import { on } from "svelte/events";
import { goto } from "$app/navigation";
import CallPipView from "./CallPipView.svelte";
import { activeCall } from "./callLinks";
import {
  copyDocumentLook,
  documentPictureInPictureOf,
  listenForAutomaticPictureInPicture,
  pictureInPictureVideo,
} from "./pipWindow";

export interface CallPictureInPictureOptions {
  readonly room: () => CallRoomView;
  readonly title: () => string;
  readonly noun: () => CallNoun;
  readonly enabled: () => boolean;
  readonly onLeave: () => void;
  readonly onPoppedOut?: (mode: CallPopOutMode) => void;
}

const AUTOMATIC_ENTRY_GRACE_MS = 3000;

const WINDOW_SIZE = { width: 360, height: 300 };

const WINDOW_BODY = "m-0 h-dvh overflow-hidden bg-background text-foreground";

class CallPictureInPicture implements CallElsewhere {
  readonly #options: CallPictureInPictureOptions;
  #automatic = false;
  #armed: ReturnType<typeof setTimeout> | null = null;
  #window: Window | null = null;
  #video: HTMLVideoElement | null = null;

  constructor(options: CallPictureInPictureOptions) {
    this.#options = options;

    $effect(() => {
      if (!options.enabled()) return;

      const room = options.room();
      const release = activeCall.hold(this);
      const stopListening = listenForAutomaticPictureInPicture(() => this.#enterFromBrowser(room));
      const stopReturning = on(document, "visibilitychange", () => {
        if (document.visibilityState === "visible") this.#close();
      });

      this.#automatic = stopListening !== null;

      return () => {
        release();
        stopListening?.();
        stopReturning();
        this.#automatic = false;
        this.#disarm();
        this.#close();
      };
    });
  }

  openElsewhere = (url: URL) => {
    const tab = window.open(url.href, "_blank");

    if (tab === null) {
      void goto(url);
      return;
    }

    tab.opener = null;
    this.#popOut();
  };

  #popOut() {
    if (this.#automatic) {
      this.#arm();
      return;
    }

    const video = document.pictureInPictureEnabled
      ? pictureInPictureVideo(this.#options.room(), document)
      : null;

    if (video === null) {
      this.#settle("none");
      return;
    }

    void video.requestPictureInPicture().then(
      () => {
        this.#video = video;
        this.#settle("video");
      },
      () => this.#settle("none"),
    );
  }

  #enterFromBrowser(room: CallRoomView) {
    const pictureInPicture = documentPictureInPictureOf(window);

    if (this.#armed === null || pictureInPicture === null) return;

    this.#disarm();
    void pictureInPicture.requestWindow(WINDOW_SIZE).then(
      (opened) => {
        this.#present(opened, room);
        this.#settle("document");
      },
      () => this.#settle("none"),
    );
  }

  #present(opened: Window, room: CallRoomView) {
    copyDocumentLook(document, opened.document);
    opened.document.title = this.#options.title();
    opened.document.body.className = WINDOW_BODY;

    const view = mount(CallPipView, {
      target: opened.document.body,
      props: { room, noun: this.#options.noun(), onLeave: this.#options.onLeave },
    });

    this.#window = opened;
    opened.addEventListener(
      "pagehide",
      () => {
        void unmount(view);
        if (this.#window === opened) this.#window = null;
      },
      { once: true },
    );
  }

  #arm() {
    this.#disarm();
    this.#armed = setTimeout(() => {
      this.#armed = null;
      this.#settle("none");
    }, AUTOMATIC_ENTRY_GRACE_MS);
  }

  #disarm() {
    if (this.#armed !== null) clearTimeout(this.#armed);

    this.#armed = null;
  }

  #settle(mode: CallPopOutMode) {
    this.#options.onPoppedOut?.(mode);
  }

  #close() {
    this.#window?.close();
    this.#window = null;

    if (this.#video !== null && document.pictureInPictureElement === this.#video) {
      void document.exitPictureInPicture().catch(() => undefined);
    }

    this.#video = null;
  }
}

export const useCallPictureInPicture = (options: CallPictureInPictureOptions) =>
  new CallPictureInPicture(options);
