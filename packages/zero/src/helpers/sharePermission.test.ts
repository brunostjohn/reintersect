import { describe, expect, it } from "@effect/vitest";
import { READABLE_SHARE_PERMISSIONS, WRITABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import { hasSharePermission, sharePermissionsAtLeast } from "#helpers/index";

describe("sharePermissionsAtLeast", () => {
  it("returns every tier for the read floor", () => {
    expect(sharePermissionsAtLeast("read")).toStrictEqual(["read", "readWrite"]);
  });

  it("excludes the read tier for the write floor", () => {
    expect(sharePermissionsAtLeast("readWrite")).toStrictEqual(["readWrite"]);
  });
});

describe("hasSharePermission", () => {
  it("accepts an equal or higher tier", () => {
    expect(hasSharePermission("read", "read")).toBe(true);
    expect(hasSharePermission("readWrite", "read")).toBe(true);
    expect(hasSharePermission("readWrite", "readWrite")).toBe(true);
  });

  it("rejects a lower tier", () => {
    expect(hasSharePermission("read", "readWrite")).toBe(false);
  });

  it("default-denies unknown permission values", () => {
    expect(hasSharePermission("readReactCommentWrite", "read")).toBe(false);
    expect(hasSharePermission("superAdmin", "read")).toBe(false);
    expect(hasSharePermission("", "read")).toBe(false);
  });
});

describe("prisma access policy parity", () => {
  it("matches the database readable permission list", () => {
    expect(new Set(sharePermissionsAtLeast("read"))).toStrictEqual(
      new Set(READABLE_SHARE_PERMISSIONS),
    );
  });

  it("matches the database writable permission list", () => {
    expect(new Set(sharePermissionsAtLeast("readWrite"))).toStrictEqual(
      new Set(WRITABLE_SHARE_PERMISSIONS),
    );
  });
});
