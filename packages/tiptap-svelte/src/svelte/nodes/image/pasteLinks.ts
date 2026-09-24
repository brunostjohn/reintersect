import type { ImageLinkAdapter, ImageLinkSource } from "./types";
import { setContext } from "svelte";

const PROVIDERS: Readonly<Record<string, ImageLinkSource>> = {
  "giphy.com": "giphy",
  "tenor.com": "tenor",
  "klipy.com": "klipy",
};

const IMAGE_LINK_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/image-link-adapter");

export const setImageLinkAdapter = (adapter: ImageLinkAdapter) =>
  setContext(IMAGE_LINK_ADAPTER_KEY, adapter);

export const getImageLinkAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(IMAGE_LINK_ADAPTER_KEY) as ImageLinkAdapter | undefined;

export const parseImageLink = (text: string) => {
  if (!text || /\s/u.test(text)) return;

  const url = URL.parse(text);
  if (!(url && ["https:", "http:"].includes(url.protocol)) || url.username || url.password) return;

  const host = url.hostname.replace(/^www\./u, "");
  const source = PROVIDERS[host];

  if (source && !url.port) {
    if (source === "giphy" && /^\/(?:gifs|stickers|embed)\/[^/]+\/?$/u.test(url.pathname)) {
      const id = url.pathname.replace(/\/$/u, "").split(/[/-]/u).at(-1);
      if (id && /^[a-zA-Z0-9]+$/u.test(id))
        return { source, src: `https://media.giphy.com/media/${id}/giphy.gif` };
    }
    if (
      source === "tenor" &&
      (/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?view\/[\w-]+\/?$/u.test(url.pathname) ||
        /^\/[a-zA-Z0-9]{4,}(?:\.gif)?\/?$/u.test(url.pathname))
    )
      return { source, src: undefined };
    if (source === "klipy" && /^\/gifs\/[^/]+\/?$/u.test(url.pathname))
      return { source, src: undefined };
    return;
  }

  if (/\.(?:gif|png|jpe?g|webp|avif|apng)$/iu.test(url.pathname))
    return { source: "direct" as const, src: url.href };
};

export const loadImageLink = (src: string, signal: AbortSignal) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    const finish = (loaded: boolean) => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      image.onload = null;
      image.onerror = null;
      if (!loaded) image.removeAttribute("src");
      resolve(loaded);
    };
    const abort = () => finish(false);
    const timeout = setTimeout(abort, 8000);
    image.onload = () => finish(true);
    image.onerror = abort;
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    else image.src = src;
  });
