import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { appsFailureLine, appsFailureTag } from "./appFailures";

const failure = (value: Record<string, unknown>) => ({
  _tag: "EffectQueryFailure",
  failure: value,
});

describe("appsFailureLine", () => {
  it("explains the registry's semantic failures", () => {
    expect(
      appsFailureLine(failure({ _tag: "AppSlugUnavailableError", reason: "reserved" }), "x"),
    ).toBe("That slug is reserved. Pick another.");
    expect(
      appsFailureLine(
        failure({ _tag: "AppRegistryLimitError", resource: "domains", limit: 20 }),
        "x",
      ),
    ).toBe("An app can claim up to 20 domains.");
    expect(
      appsFailureLine(
        failure({ _tag: "AppGithubRepositoryNotFoundError", repository: "acme/missing" }),
        "x",
      ),
    ).toBe("We can't see acme/missing. Install the Reintersect GitHub app on it first.");
    expect(
      appsFailureLine(
        failure({ _tag: "AppVersionNotDeployableError", reason: "MissingBundle" }),
        "x",
      ),
    ).toBe("That version has no stored bundle to deploy.");
    expect(
      appsFailureLine(
        failure({ _tag: "AppFieldManagedByManifestError", appId: "app-1", fields: ["name"] }),
        "x",
      ),
    ).toBe(
      "Your app's code sets the name, description and endpoint URL. Change them there, then deploy.",
    );
    expect(appsFailureLine(failure({ _tag: "AppIconSetInCodeError", appId: "app-1" }), "x")).toBe(
      "Your app's code sets this icon. Change it there, then publish a new version.",
    );
    expect(
      appsFailureLine(failure({ _tag: "AppMcpHostUnverifiedError", appId: "app-1" }), "x"),
    ).toBe(
      "This app's MCP server isn't on a domain the app has verified. Verify that domain, then try again.",
    );
  });

  it("falls back for unknown failures and transport errors", () => {
    expect(appsFailureLine(failure({ _tag: "DbError" }), "Try again.")).toBe("Try again.");
    expect(appsFailureLine(new Error("offline"), "Try again.")).toBe("Try again.");
  });
});

describe("appsFailureTag", () => {
  it("reads the tag of an RPC failure", () => {
    expect(appsFailureTag(failure({ _tag: "AppNotHostedError" }))).toEqual(
      Option.some("AppNotHostedError"),
    );
    expect(appsFailureTag("nope")).toEqual(Option.none());
  });
});
