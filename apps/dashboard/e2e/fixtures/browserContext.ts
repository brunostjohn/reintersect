import type { BrowserContextOptions, Page } from "@playwright/test";

export const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;

export const DESKTOP_CONTEXT_OPTIONS = {
  viewport: DESKTOP_VIEWPORT,
  isMobile: false,
  hasTouch: false,
} satisfies BrowserContextOptions;

export const PHONE_VIEWPORT = { width: 390, height: 844 } as const;

export const PHONE_CONTEXT_OPTIONS = {
  viewport: PHONE_VIEWPORT,
  isMobile: true,
  hasTouch: true,
} satisfies BrowserContextOptions;

export const UI_PHONE_BREAKPOINT_PX = 768;

export const isPhoneViewport = (page: Page) =>
  (page.viewportSize()?.width ?? DESKTOP_VIEWPORT.width) < UI_PHONE_BREAKPOINT_PX;
