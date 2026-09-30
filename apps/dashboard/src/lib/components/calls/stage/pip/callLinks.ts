import type { CallElsewhere, LinkClick } from "./types";
import { Option } from "effect";

const PRIMARY_BUTTON = 0;

const SAME_TAB_TARGETS: ReadonlySet<string> = new Set(["", "_self"]);

const parseUrl = Option.liftThrowable((href: string, origin: string) => new URL(href, origin));

export const callLinkUrl = (click: LinkClick, origin: string) => {
  const { anchor } = click;

  if (anchor === null || click.defaultPrevented || click.button !== PRIMARY_BUTTON) return null;
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null;
  if (anchor.download || !SAME_TAB_TARGETS.has(anchor.target)) return null;

  return Option.getOrNull(
    Option.filter(parseUrl(anchor.href, origin), (url) => url.origin === origin),
  );
};

export const linkClickOf = (event: MouseEvent): LinkClick => {
  const [origin] = event.composedPath();
  const anchor = origin instanceof Element ? origin.closest<HTMLAnchorElement>("a[href]") : null;

  return {
    button: event.button,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    defaultPrevented: event.defaultPrevented,
    anchor:
      anchor === null
        ? null
        : { href: anchor.href, target: anchor.target, download: anchor.hasAttribute("download") },
  };
};

class ActiveCall {
  #current: CallElsewhere | null = null;

  get current() {
    return this.#current;
  }

  hold = (call: CallElsewhere) => {
    this.#current = call;

    return () => {
      if (this.#current === call) this.#current = null;
    };
  };
}

export const activeCall = new ActiveCall();

export const keepCallOnLinkClick = (event: MouseEvent) => {
  const call = activeCall.current;

  if (call === null) return;

  const url = callLinkUrl(linkClickOf(event), window.location.origin);

  if (url === null) return;

  event.preventDefault();
  call.openElsewhere(url);
};
