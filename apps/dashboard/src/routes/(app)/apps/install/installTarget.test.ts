import { Option, Record } from "effect";
import { describe, expect, it } from "vitest";
import {
  directInstallSearchOf,
  PUBLISH_PARAM,
  reconsentSearchOf,
} from "$lib/components/apps/reconsentLink";
import { installTargetOf, originOf } from "./installTarget";

const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const linkParams = (overrides: Record.ReadonlyRecord<string, string | undefined> = {}) =>
  new URLSearchParams(
    Record.filterMap(
      {
        client_id: "app_client",
        redirect_uri: "https://launchpad.example.com/reintersect/callback",
        code_challenge: CHALLENGE,
        code_challenge_method: "S256",
        state: "opaque-state",
        ...overrides,
      },
      Option.fromNullable,
    ),
  );

describe("installTargetOf", () => {
  it("opens a publish request review", () => {
    expect(installTargetOf(new URLSearchParams({ [PUBLISH_PARAM]: "request_1" }))).toEqual({
      _tag: "publish",
      requestId: "request_1",
    });
    expect(installTargetOf(new URLSearchParams({ [PUBLISH_PARAM]: "" }))).toEqual({
      _tag: "invalid",
    });
  });

  it("opens a direct install for an app id", () => {
    expect(installTargetOf(new URLSearchParams(directInstallSearchOf("app_1")))).toEqual({
      _tag: "direct",
      appId: "app_1",
    });
    expect(installTargetOf(new URLSearchParams(directInstallSearchOf("")))).toEqual({
      _tag: "invalid",
    });
  });

  it("prefers a complete install link over a direct app id", () => {
    expect(installTargetOf(linkParams({ app: "app_1" }))._tag).toBe("install");
  });

  it("maps the install link params to the consent payload", () => {
    expect(installTargetOf(linkParams())).toEqual({
      _tag: "install",
      link: {
        clientId: "app_client",
        redirectUri: "https://launchpad.example.com/reintersect/callback",
        codeChallenge: CHALLENGE,
        codeChallengeMethod: "S256",
        state: "opaque-state",
      },
    });
  });

  it("keeps a link without state", () => {
    const target = installTargetOf(linkParams({ state: undefined }));

    expect(target).toMatchObject({ _tag: "install", link: { clientId: "app_client" } });
    expect(target._tag === "install" && target.link.state).toBeFalsy();
  });

  it("treats a link with missing params as invalid", () => {
    expect(installTargetOf(linkParams({ client_id: undefined }))).toEqual({ _tag: "invalid" });
    expect(installTargetOf(linkParams({ code_challenge: undefined }))).toEqual({
      _tag: "invalid",
    });
    expect(installTargetOf(new URLSearchParams())).toEqual({ _tag: "invalid" });
  });

  it("treats an oversized param as invalid instead of sending it", () => {
    expect(installTargetOf(linkParams({ state: "x".repeat(2000) }))).toEqual({ _tag: "invalid" });
  });

  it("opens the reconsent view for an install id", () => {
    expect(installTargetOf(new URLSearchParams(reconsentSearchOf("install_1")))).toEqual({
      _tag: "reconsent",
      installId: "install_1",
    });
  });

  it("prefers a complete install link over a reconsent id", () => {
    expect(installTargetOf(linkParams({ reconsent: "install_1" }))._tag).toBe("install");
  });
});

describe("originOf", () => {
  it("returns the origin of a URL and nothing for garbage", () => {
    expect(originOf("https://launchpad.example.com/cb?code=1")).toBe(
      "https://launchpad.example.com",
    );
    expect(originOf("not a url")).toBeUndefined();
  });
});
