import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  RETURN_PATH_PARAM,
  returnPathFromUrl,
  returnPathSearch,
  safeReturnPath,
} from "$lib/components/auth/returnPath";

const INSTALL_PATH =
  "/apps/install?client_id=rac_acme&redirect_uri=https%3A%2F%2Facme.example.com%2Fcb&state=x%2Fy";

describe("safeReturnPath", () => {
  it("keeps the install link path and query", () => {
    expect(safeReturnPath(INSTALL_PATH)).toEqual(Option.some(INSTALL_PATH));
    expect(safeReturnPath("/apps/install")).toEqual(Option.some("/apps/install"));
    expect(safeReturnPath("/apps/install?reconsent=install_1#top")).toEqual(
      Option.some("/apps/install?reconsent=install_1"),
    );
  });

  it("keeps the CLI approval link and its code", () => {
    expect(safeReturnPath("/cli?code=ABCD-EFGH")).toEqual(Option.some("/cli?code=ABCD-EFGH"));
    expect(safeReturnPath("/clipboard")).toEqual(Option.none());
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(safeReturnPath("https://evil.example/apps/install")).toEqual(Option.none());
    expect(safeReturnPath("//evil.example/apps/install")).toEqual(Option.none());
    expect(safeReturnPath("javascript:alert(1)")).toEqual(Option.none());
    expect(safeReturnPath("apps/install")).toEqual(Option.none());
  });

  it("rejects backslash, whitespace and control character tricks", () => {
    expect(safeReturnPath("/\\evil.example/apps/install")).toEqual(Option.none());
    expect(safeReturnPath("/apps/install\\..\\..\\evil")).toEqual(Option.none());
    expect(safeReturnPath("/\t/evil.example/apps/install")).toEqual(Option.none());
    expect(safeReturnPath("/\n/evil.example/apps/install")).toEqual(Option.none());
    expect(safeReturnPath(" //evil.example/apps/install")).toEqual(Option.none());
  });

  it("only returns to routes that opted in, after normalising the path", () => {
    expect(safeReturnPath("/settings/workspace")).toEqual(Option.none());
    expect(safeReturnPath("/apps/installer")).toEqual(Option.none());
    expect(safeReturnPath("/apps/install/../../settings")).toEqual(Option.none());
    expect(safeReturnPath("/apps/install/%2e%2e/%2e%2e/settings")).toEqual(Option.none());
    expect(safeReturnPath("/")).toEqual(Option.none());
    expect(safeReturnPath(null)).toEqual(Option.none());
    expect(safeReturnPath(undefined)).toEqual(Option.none());
  });
});

describe("returnPathSearch", () => {
  it("carries the current install link to sign-in", () => {
    const search = returnPathSearch(INSTALL_PATH);
    const auth = new URL(`https://app.test/auth${search}`);

    expect(auth.searchParams.get(RETURN_PATH_PARAM)).toBe(INSTALL_PATH);
    expect(returnPathFromUrl(auth)).toEqual(Option.some(INSTALL_PATH));
  });

  it("adds nothing for other routes", () => {
    expect(returnPathSearch("/circles/general?x=1")).toBe("");
    expect(returnPathSearch("/")).toBe("");
  });
});

describe("returnPathFromUrl", () => {
  it("ignores a missing or unsafe returnTo", () => {
    expect(returnPathFromUrl(new URL("https://app.test/auth"))).toEqual(Option.none());
    expect(
      returnPathFromUrl(
        new URL("https://app.test/auth?returnTo=%2F%2Fevil.example%2Fapps%2Finstall"),
      ),
    ).toEqual(Option.none());
    expect(
      returnPathFromUrl(new URL("https://app.test/auth?returnTo=https%3A%2F%2Fevil.example")),
    ).toEqual(Option.none());
  });
});
