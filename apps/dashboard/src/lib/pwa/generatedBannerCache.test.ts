import { it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, expect, vi } from "vitest";
import { evictFailedGeneratedBanner } from "./generatedBannerCache";
import { GENERATED_BANNER_CACHE_NAME } from "./runtimeImageCache";

afterEach(() => vi.unstubAllGlobals());

it.effect("evicts a failed opaque generated banner without touching uploaded images", () =>
  Effect.gen(function* () {
    const remove = vi.fn().mockResolvedValue(true);
    const open = vi.fn().mockResolvedValue({ delete: remove });
    vi.stubGlobal("caches", { open });
    yield* evictFailedGeneratedBanner("https://avatar.vercel.sh/design");
    expect(open).toHaveBeenCalledExactlyOnceWith(GENERATED_BANNER_CACHE_NAME);
    expect(remove).toHaveBeenCalledExactlyOnceWith("https://avatar.vercel.sh/design");
    yield* evictFailedGeneratedBanner("https://api.reintersect.com/asset/banner/key");
    yield* evictFailedGeneratedBanner("/__api/asset/banner/key");
    expect(remove).toHaveBeenCalledOnce();
  }),
);

it.effect("cache access failure does not prevent the normal image fallback", () =>
  Effect.gen(function* () {
    vi.stubGlobal("caches", { open: vi.fn().mockRejectedValue(new Error("Storage unavailable")) });
    yield* evictFailedGeneratedBanner("https://avatar.vercel.sh/design");
  }),
);
