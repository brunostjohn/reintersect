const LINK_OPEN = /<a\b[^>]*>/giu;

const LINK_CLOSE = /<\/a\s*>/giu;

const INERT_LINK_OPEN =
  '<span class="underline decoration-current/40 underline-offset-2" data-inert-link>';

export const inertHtml = (html: string) =>
  html.replace(LINK_OPEN, INERT_LINK_OPEN).replace(LINK_CLOSE, "</span>");
