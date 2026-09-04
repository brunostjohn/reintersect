import { it } from "@effect/vitest";
import { Effect, FiberRef, Schema } from "effect";
import { describe, expect } from "vitest";
import { CurrentProduct, mutationProduct, normalizeProduct } from "./product";

describe("product attribution", () => {
  it.each(["web", "mobile", "pwa", "desktop", "sdk"])("accepts %s", (product) => {
    expect(normalizeProduct(product)).toBe(product);
  });

  it.each([undefined, null, "mcp", "WEB", "web, sdk", "", { product: "web" }])(
    "normalizes invalid input %j",
    (product) => expect(normalizeProduct(product)).toBe("unknown"),
  );

  it.effect("isolates concurrent request products and restores the parent context", () =>
    Effect.gen(function* () {
      const products = yield* Effect.all(
        [
          FiberRef.get(CurrentProduct).pipe(Effect.locally(CurrentProduct, "web")),
          FiberRef.get(CurrentProduct).pipe(Effect.locally(CurrentProduct, "sdk")),
        ],
        { concurrency: "unbounded" },
      );
      expect(products).toEqual(["web", "sdk"]);
      expect(yield* FiberRef.get(CurrentProduct)).toBe("unknown");
    }),
  );

  it.effect("keeps a queued PWA mutation attributed to PWA when replayed by web", () =>
    Effect.gen(function* () {
      expect(yield* FiberRef.get(CurrentProduct)).toBe("web");
      expect(mutationProduct({ id: "queued-1", __reintersectProduct: "pwa" })).toBe("pwa");
      expect(mutationProduct({ id: "missing-origin" })).toBe("unknown");
    }).pipe(Effect.locally(CurrentProduct, "web")),
  );

  it("retains the originating product through mutation validation and serialized replay", async () => {
    const validator = Schema.standardSchemaV1(Schema.Struct({ id: Schema.String }), {
      onExcessProperty: "preserve",
    });
    const input = { id: "queued-1", __reintersectProduct: "pwa" };
    const result = await validator["~standard"].validate(input);
    expect(result.issues).toBeUndefined();
    if (result.issues) return;
    expect(mutationProduct(JSON.parse(JSON.stringify(result.value)))).toBe("pwa");
    expect(mutationProduct({ id: "old", __reintersectProduct: "mcp" })).toBe("unknown");
  });
});
