import type { TextTrackLike } from "media-chrome/dist/utils/TextTrackLike.js";
import type { Attachment } from "svelte/attachments";
import { MediaUIEvents } from "media-chrome/dist/constants.js";
import { formatTextTrackObj, parseTextTracksStr } from "media-chrome/dist/utils/captions.js";

const MEDIA_STATE_ATTRIBUTES = [
  "mediapaused",
  "mediavolumelevel",
  "mediaisfullscreen",
  "mediaispip",
  "mediaplaybackrate",
  "mediasubtitleslist",
  "mediasubtitlesshowing",
];

export const CAPTIONS_OFF_VALUE = "off";

const NEVER_AUTOHIDE = "-1";

const readTracks = (controller: Element, attribute: string) => {
  const value = controller.getAttribute(attribute);

  return value ? parseTextTracksStr(value) : [];
};

const readAutohide = (controller: HTMLElement) => {
  const property: unknown = Reflect.get(controller, "autohide");

  return typeof property === "string" ? property : controller.getAttribute("autohide");
};

export class MediaState {
  paused = $state(true);
  muted = $state(false);
  fullscreen = $state(false);
  pip = $state(false);
  playbackRate = $state(1);
  subtitlesList = $state.raw<TextTrackLike[]>([]);
  subtitlesShowing = $state.raw<TextTrackLike[]>([]);
  controller = $state.raw<HTMLElement | null>(null);

  readonly captionsValue = $derived(
    this.subtitlesShowing[0] ? formatTextTrackObj(this.subtitlesShowing[0]) : CAPTIONS_OFF_VALUE,
  );

  readonly attach: Attachment<HTMLElement> = (node) => {
    const controller = node.closest<HTMLElement>("media-controller");

    if (!controller) return;

    const read = () => {
      this.paused = controller.hasAttribute("mediapaused");
      this.muted = controller.getAttribute("mediavolumelevel") === "off";
      this.fullscreen = controller.hasAttribute("mediaisfullscreen");
      this.pip = controller.hasAttribute("mediaispip");
      this.playbackRate = Number(controller.getAttribute("mediaplaybackrate") ?? 1) || 1;
      this.subtitlesList = readTracks(controller, "mediasubtitleslist");
      this.subtitlesShowing = readTracks(controller, "mediasubtitlesshowing");
    };

    this.controller = controller;
    read();

    const observer = new MutationObserver(read);

    observer.observe(controller, { attributes: true, attributeFilter: MEDIA_STATE_ATTRIBUTES });

    return () => {
      observer.disconnect();
      this.controller = null;
    };
  };

  #chromeHolds = 0;
  #heldController: HTMLElement | null = null;
  #heldAutohide: string | null = null;

  readonly holdChrome = (open: boolean) => {
    if (open) {
      if (this.#chromeHolds === 0) {
        this.#heldController = this.controller;
        this.#heldAutohide = this.controller ? readAutohide(this.controller) : null;
        this.controller?.setAttribute("autohide", NEVER_AUTOHIDE);
      }

      this.#chromeHolds += 1;
      return;
    }

    if (this.#chromeHolds === 0) return;

    this.#chromeHolds -= 1;

    if (this.#chromeHolds > 0) return;

    if (this.#heldAutohide === null) {
      this.#heldController?.removeAttribute("autohide");
    } else {
      this.#heldController?.setAttribute("autohide", this.#heldAutohide);
    }

    this.#heldController = null;
  };

  readonly #request = (type: string, detail?: unknown) => {
    this.controller?.dispatchEvent(
      new CustomEvent(type, { detail, bubbles: true, composed: true }),
    );
  };

  readonly setPlaybackRate = (rate: number) => {
    this.#request(MediaUIEvents.MEDIA_PLAYBACK_RATE_REQUEST, rate);
  };

  readonly setCaptions = (value: string) => {
    if (value === this.captionsValue) return;

    if (this.subtitlesShowing.length > 0) {
      this.#request(MediaUIEvents.MEDIA_DISABLE_SUBTITLES_REQUEST, this.subtitlesShowing);
    }

    const tracks = this.subtitlesList.filter((track) => formatTextTrackObj(track) === value);

    if (tracks.length > 0) this.#request(MediaUIEvents.MEDIA_SHOW_SUBTITLES_REQUEST, tracks);
  };
}
