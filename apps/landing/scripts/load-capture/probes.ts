import type { ProbeDefinition, SectionDefinition } from "./types.ts";

export const FONT_FAMILY = "Geist Variable";

export const FONT_FALLBACK = "sans-serif";

export const DITHER_SELECTOR = ".homepage-hero-field";

export const DITHER_RESOLVED_SELECTOR = ".dither-ready, .dither-fallback";

export const REMOTE_SELECTOR = "form:has(#homepage-hero-email) p";

export const PROBE_STYLE_PROPERTIES = [
  "fontFamily",
  "fontWeight",
  "fontSize",
  "lineHeight",
  "letterSpacing",
  "display",
  "borderTopWidth",
  "borderTopColor",
  "borderRadius",
  "backgroundColor",
  "color",
  "paddingInlineStart",
  "height",
];

const textProbe = (weight: number, size: number) => ({
  weight,
  size,
  sample: null,
  fallback: FONT_FALLBACK,
});

export const PROBES: ProbeDefinition[] = [
  { id: "hero-title", selector: "h1#homepage-title", font: textProbe(540, 116) },
  { id: "hero-body", selector: ".homepage-invitation > p", font: textProbe(400, 17) },
  { id: "waitlist-helper", selector: REMOTE_SELECTOR, font: textProbe(400, 12) },
  { id: "chapter-title", selector: "#discuss .chapter-copy h2", font: textProbe(510, 58) },
  { id: "mention-demo", selector: "#discuss .demo-person-mention", font: textProbe(400, 16) },
  { id: "mention-bento", selector: "#decide .mention", font: textProbe(400, 14.5) },
  { id: "dither-hero", selector: DITHER_SELECTOR, font: null },
  { id: "portrait", selector: "#testimonial .proof-portrait", font: null },
  { id: "nav", selector: "header.homepage-nav", font: null },
  { id: "footer", selector: "footer.homepage-footer", font: null },
];

export const SECTIONS: SectionDefinition[] = [
  { id: "nav", selector: "header.homepage-nav" },
  { id: "hero", selector: "section.homepage-opening" },
  { id: "discuss", selector: "#discuss" },
  { id: "decide", selector: "#decide" },
  { id: "testimonial", selector: "#testimonial" },
  { id: "remember", selector: "#remember" },
  { id: "build", selector: "#build" },
  { id: "supporting", selector: "section.homepage-practical" },
  { id: "closing", selector: "section.closing-invitation" },
  { id: "footer", selector: "footer.homepage-footer" },
];

export const SECTION_IDS = SECTIONS.map((section) => section.id);
