import {
  IntegrationAdapterError,
  IntegrationAdapterMisconfiguredCause,
  IntegrationDBConnectionCause,
  IntegrationMissingCodeCause,
  IntegrationProviderError,
  IntegrationProviderRejectedGrantCause,
  IntegrationRefreshRejectedCause,
  IntegrationSetupStateNotFoundCause,
  IntegrationStateMismatchCause,
  RedisError,
  RedisGetCause,
} from "@reintersect/effect/errors";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  callbackReasonFor,
  describeIntegrationFailure,
  providerFromSlug,
  toolkitSlugForProvider,
} from "./integrations.utils";

const adapterFailure = (cause: typeof IntegrationAdapterError.Type.cause) =>
  new IntegrationAdapterError({ cause });

const providerFailure = (cause: typeof IntegrationProviderError.Type.cause) =>
  new IntegrationProviderError({ cause });

const noOriginal = { originalError: Option.none() };

describe("callbackReasonFor", () => {
  it("separates an expired setup session from a tampered state", () => {
    expect(
      callbackReasonFor(providerFailure(new IntegrationSetupStateNotFoundCause(noOriginal))),
    ).toBe("integration-session-expired");

    expect(callbackReasonFor(adapterFailure(new IntegrationStateMismatchCause(noOriginal)))).toBe(
      "integration-state-mismatch",
    );
  });

  it("reports a provider refusal distinctly from a missing code", () => {
    expect(
      callbackReasonFor(adapterFailure(new IntegrationProviderRejectedGrantCause(noOriginal))),
    ).toBe("integration-rejected");

    expect(callbackReasonFor(adapterFailure(new IntegrationMissingCodeCause(noOriginal)))).toBe(
      "integration-state-mismatch",
    );
  });

  it("reports missing credentials as configuration, not as a user error", () => {
    expect(
      callbackReasonFor(adapterFailure(new IntegrationAdapterMisconfiguredCause(noOriginal))),
    ).toBe("integration-not-configured");
  });

  it("falls back to unavailable for infrastructure failures", () => {
    expect(callbackReasonFor(providerFailure(new IntegrationDBConnectionCause(noOriginal)))).toBe(
      "integration-unavailable",
    );

    expect(
      callbackReasonFor(new RedisError({ cause: new RedisGetCause({ message: "get failed" }) })),
    ).toBe("integration-unavailable");
  });
});

describe("describeIntegrationFailure", () => {
  it("asks the member to reconnect when a stored refresh token stops being accepted", () => {
    const failure = describeIntegrationFailure({
      provider: "Github",
      operation: "getCredentials",
      error: adapterFailure(new IntegrationRefreshRejectedCause(noOriginal)),
    });

    expect(failure.cause._tag).toBe("IntegrationReauthenticationRequiredCause");
    expect(failure.message).toBe("This connection needs to be reconnected");
  });
});

describe("provider slug mapping", () => {
  it("round-trips the slugs the OAuth callback path uses", () => {
    expect(Option.getOrNull(providerFromSlug("GitHub"))).toBe("Github");
    expect(Option.getOrNull(providerFromSlug("linear"))).toBe("Linear");
    expect(Option.isNone(providerFromSlug("slack"))).toBe(true);

    expect(toolkitSlugForProvider("Github")).toBe("github");
    expect(toolkitSlugForProvider("Linear")).toBe("linear");
  });
});
