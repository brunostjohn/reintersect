/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PublishRequest } from "./publishRequest";
import { publishesInPlace, publishHandledLine } from "./publishRequest";

const NO_ACCESS = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
};

const request = (overrides: Partial<PublishRequest> = {}) =>
  ({
    status: "pending",
    app: { name: "Launchpad" },
    added: NO_ACCESS,
    installConfig: null,
    missingEnv: [],
    workspaceInstall: "active",
    canDecide: true,
    ...overrides,
  }) as unknown as PublishRequest;

describe("publishesInPlace", () => {
  it("publishes in place only when nothing needs a review", () => {
    expect(publishesInPlace(request())).toBe(true);
    expect(publishesInPlace(request({ missingEnv: ["API_KEY"] }))).toBe(false);
    expect(publishesInPlace(request({ workspaceInstall: "suspended" }))).toBe(false);
    expect(
      publishesInPlace(request({ added: { ...NO_ACCESS, scopes: ["conversations:read"] } })),
    ).toBe(false);
  });
});

describe("publishHandledLine", () => {
  it("says who decided, or that it waits for an admin", () => {
    expect(publishHandledLine(request())).toBeNull();
    expect(publishHandledLine(request({ status: "approved" }))).toBe("Launchpad is published");
    expect(publishHandledLine(request({ canDecide: false }))).toBe(
      "Waiting for an owner or admin to review it.",
    );
  });
});
