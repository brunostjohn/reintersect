import type { BrowserContextOptions } from "@playwright/test";

export const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;

export const DESKTOP_CONTEXT_OPTIONS = {
  viewport: DESKTOP_VIEWPORT,
  isMobile: false,
  hasTouch: false,
} satisfies BrowserContextOptions;
