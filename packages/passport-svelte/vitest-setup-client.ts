import { vi } from "vitest";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn((media: string) => ({
    matches: false,
    media,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

Object.defineProperty(Element.prototype, "animate", {
  configurable: true,
  value: vi.fn(),
  writable: true,
});

Object.defineProperty(window, "ResizeObserver", {
  configurable: true,
  writable: true,
  value: class QuietResizeObserver {
    observe() {
      return undefined;
    }

    disconnect() {
      return undefined;
    }
  },
});
