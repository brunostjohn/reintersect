/// <reference types="jest" />

import { stringHash } from "@reintersect/facehash/core";
import { PixelRatio } from "react-native";
import { facehashRasterKey } from "./facehashRasterKey";

const bucketOf = (id: string) => stringHash(id) % 180;

it("keys a face by its hash bucket, initials, size and screen scale", () => {
  const key = facehashRasterKey({ id: "member-a", initials: "BS", size: 32 });

  expect(key).toBe(`f${bucketOf("member-a")}-42_53-32-${PixelRatio.get()}`);
});

it("shares one raster between ids that land in the same bucket", () => {
  const ids = Array.from({ length: 181 }, (_, index) => `member-${index}`);
  const twins = ids.flatMap((id, index) =>
    ids
      .slice(index + 1)
      .flatMap((other) => (bucketOf(other) === bucketOf(id) ? [[id, other]] : [])),
  );
  const [first = "", second = ""] = twins[0] ?? [];

  expect(first).not.toBe(second);
  expect(facehashRasterKey({ id: first, initials: "AL", size: 16 })).toBe(
    facehashRasterKey({ id: second, initials: "AL", size: 16 }),
  );
});

it("separates sizes and initials, and names an empty initials face", () => {
  const base = { id: "member-a", initials: "", size: 32 };

  expect(facehashRasterKey(base)).toContain("-none-");
  expect(facehashRasterKey({ ...base, size: 16 })).not.toBe(facehashRasterKey(base));
  expect(facehashRasterKey({ ...base, initials: "É" })).toContain("-c9-");
});
