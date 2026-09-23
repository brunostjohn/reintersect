import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

const localStorageBacking = new Map<string, string>();

const localStorageMock: Storage = {
  clear: vi.fn(() => localStorageBacking.clear()),
  getItem: vi.fn((key: string) => localStorageBacking.get(key) ?? null),
  key: vi.fn((index: number) => [...localStorageBacking.keys()][index] ?? null),
  get length() {
    return localStorageBacking.size;
  },
  removeItem: vi.fn((key: string) => localStorageBacking.delete(key)),
  setItem: vi.fn((key: string, value: string) => localStorageBacking.set(key, String(value))),
};

Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: new Proxy(localStorageMock, {
    ownKeys: () => [...localStorageBacking.keys()],
    getOwnPropertyDescriptor: (target, property) =>
      typeof property === "string" && localStorageBacking.has(property)
        ? { configurable: true, enumerable: true, value: localStorageBacking.get(property) }
        : Object.getOwnPropertyDescriptor(target, property),
  }),
});

// required for svelte5 + jsdom as jsdom does not support matchMedia
Object.defineProperty(window, "matchMedia", {
  writable: true,
  enumerable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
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

Object.defineProperty(Element.prototype, "scrollIntoView", {
  configurable: true,
  value: vi.fn(),
  writable: true,
});

// add more mocks here if you need them
