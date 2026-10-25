import type { ProbeDefinition, SectionDefinition } from "./types.ts";

export const FONT_FAMILY = "Geist Variable";

export const FONT_FALLBACK = "sans-serif";

export const DITHER_SELECTOR = ".hero .scene-demo-field";

export const DITHER_RESOLVED_SELECTOR = ".dither-ready, .dither-fallback";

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

const sceneSection = (scene: string) => `section[aria-labelledby="scene-${scene}-title"]`;

export const PROBES: ProbeDefinition[] = [
  { id: "hero-title", selector: "h1#hero-title", font: textProbe(540, 116) },
  { id: "hero-body", selector: ".hero-subtitle", font: textProbe(400, 17) },
  { id: "scene-title", selector: "h2#scene-knows-title", font: textProbe(510, 58) },
  { id: "after-title", selector: "h2#bento-title", font: textProbe(510, 58) },
  { id: "dither-hero", selector: DITHER_SELECTOR, font: null },
  { id: "hero-frame", selector: ".hero .scene-frame", font: null },
  { id: "portrait", selector: "#testimonial .proof-portrait", font: null },
  { id: "nav", selector: "header.homepage-nav", font: null },
  { id: "footer", selector: "footer.homepage-footer", font: null },
];

export const SECTIONS: SectionDefinition[] = [
  { id: "nav", selector: "header.homepage-nav" },
  { id: "hero", selector: "section.hero" },
  { id: "knows", selector: sceneSection("knows") },
  { id: "waiting", selector: sceneSection("waiting") },
  { id: "decision", selector: sceneSection("decision") },
  { id: "agent", selector: sceneSection("agent") },
  { id: "remembers", selector: sceneSection("remembers") },
  { id: "testimonial", selector: "#testimonial" },
  { id: "bento", selector: "section.bento" },
  { id: "faq", selector: "section.faq" },
  { id: "close", selector: "section.after-close" },
  { id: "footer", selector: "footer.homepage-footer" },
];

export const SECTION_IDS = SECTIONS.map((section) => section.id);
