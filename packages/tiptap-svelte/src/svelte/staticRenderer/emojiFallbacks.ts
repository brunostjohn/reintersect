import type { Attachment } from "svelte/attachments";
import { m } from "@reintersect/copy/messages";
import { emojiNodePresentation, emojiVersionSample } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Option, pipe } from "effect";

type EmojiSupportProbe = (unicode: string) => boolean;

interface ProbeCache {
  probe?: Promise<EmojiSupportProbe>;
}

interface EmojiFallback {
  readonly span: HTMLElement;
  readonly src: string;
  readonly alt: string;
}

const EMOJI_SELECTOR = 'span[data-type="emoji"]';

const probeCache: ProbeCache = {};
const supportByVersion = new Map<number, boolean>();

const loadProbe = () =>
  (probeCache.probe ??= import("is-emoji-supported").then(
    ({ isEmojiSupported }) => isEmojiSupported,
  ));

const isVersionSupported = (version: number, probe: EmojiSupportProbe) => {
  const known = supportByVersion.get(version);
  if (known !== undefined) return known;

  const supported =
    version !== 0 &&
    Option.match(emojiVersionSample(version), { onNone: () => false, onSome: probe });
  supportByVersion.set(version, supported);
  return supported;
};

const fallbackFor = (span: HTMLElement, probe: EmojiSupportProbe) =>
  pipe(
    emojiNodePresentation(span.dataset.name),
    Option.flatMap(({ name, version, fallbackImage }) =>
      pipe(
        Option.fromNullable(fallbackImage),
        Option.filter(() => !isVersionSupported(version, probe)),
        Option.map(
          (src): EmojiFallback => ({ span, src, alt: m.editor_emoji_fallback_alt({ name }) }),
        ),
      ),
    ),
  );

const fallbackImageElement = ({ span, src, alt }: EmojiFallback) => {
  const image = span.ownerDocument.createElement("img");
  image.src = src;
  image.alt = alt;
  image.setAttribute("draggable", "false");
  image.setAttribute("loading", "lazy");
  image.setAttribute("align", "absmiddle");
  return image;
};

const unswappedEmoji = (container: HTMLElement) =>
  Array.filter(
    Array.fromIterable(container.querySelectorAll<HTMLElement>(EMOJI_SELECTOR)),
    (span) => span.querySelector("img") === null,
  );

const swapUnsupportedEmoji = (spans: ReadonlyArray<HTMLElement>, probe: EmojiSupportProbe) => {
  const fallbacks = Array.filterMap(spans, (span) => fallbackFor(span, probe));

  for (const fallback of fallbacks) fallback.span.replaceChildren(fallbackImageElement(fallback));
};

export const emojiFallbacks: Attachment<HTMLElement> = (container) => {
  const lifecycle = { detached: false };
  const swap = () => {
    const spans = unswappedEmoji(container);
    if (spans.length === 0) return;

    void loadProbe().then((probe) => {
      if (!lifecycle.detached) swapUnsupportedEmoji(spans, probe);
    });
  };
  const observer = new MutationObserver(swap);

  swap();
  observer.observe(container, { childList: true, subtree: true });

  return () => {
    lifecycle.detached = true;
    observer.disconnect();
  };
};
