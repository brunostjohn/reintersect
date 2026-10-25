import { it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, describe, expect, vi } from "vitest";
import { requestPersistentStorage } from "./stagedPersistence";

interface BrowserOptions {
  readonly chromium: boolean;
  readonly installed: boolean;
  readonly persisted?: boolean;
}

const stubBrowser = ({ chromium, installed, persisted = false }: BrowserOptions) => {
  const storage = {
    persisted: vi.fn(() => Promise.resolve(persisted)),
    persist: vi.fn(() => Promise.resolve(true)),
  };

  vi.stubGlobal("navigator", chromium ? { userAgentData: { brands: [] }, storage } : { storage });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: installed && query === "(display-mode: standalone)",
  }));

  return storage;
};

afterEach(() => vi.unstubAllGlobals());

describe("requestPersistentStorage", () => {
  it.effect.each([
    { label: "Chromium", chromium: true, installed: false },
    { label: "an installed app", chromium: false, installed: true },
  ])("asks to keep the site's storage in $label, which answers without a prompt", (browser) =>
    Effect.gen(function* () {
      const storage = stubBrowser(browser);

      yield* requestPersistentStorage;

      expect(storage.persisted).toHaveBeenCalledOnce();
      expect(storage.persist).toHaveBeenCalledOnce();
    }),
  );

  it.effect("never asks in a browser tab that would prompt, such as Firefox", () =>
    Effect.gen(function* () {
      const storage = stubBrowser({ chromium: false, installed: false });

      yield* requestPersistentStorage;

      expect(storage.persisted).not.toHaveBeenCalled();
      expect(storage.persist).not.toHaveBeenCalled();
    }),
  );

  it.effect("doesn't ask again once the storage is already kept", () =>
    Effect.gen(function* () {
      const storage = stubBrowser({ chromium: true, installed: false, persisted: true });

      yield* requestPersistentStorage;

      expect(storage.persist).not.toHaveBeenCalled();
    }),
  );

  it.effect("settles quietly when the browser has no storage manager or refuses", () =>
    Effect.gen(function* () {
      vi.stubGlobal("navigator", { userAgentData: { brands: [] } });

      yield* requestPersistentStorage;

      const storage = stubBrowser({ chromium: true, installed: false });

      storage.persist.mockImplementation(() => Promise.reject(new Error("refused")));

      yield* requestPersistentStorage;

      expect(storage.persist).toHaveBeenCalledOnce();
    }),
  );
});
