import type { IntegrationStatusRow } from "./workspaceIntegrationStatus";
import { describe, expect, it } from "vitest";
import {
  integrationDirectoryDetail,
  integrationHeaderFacts,
  integrationTone,
  isIntegrationLive,
} from "./workspaceIntegrationStatus";

const DESCRIPTION = "Issues show up in conversations.";
const CONNECTED_AT = Date.UTC(2026, 8, 12, 9, 0, 0);
const FAILED_AT = Date.UTC(2026, 8, 20, 9, 0, 0);

const CONNECTED: IntegrationStatusRow = {
  provider: "Linear",
  status: "Active",
  accountLabel: "Acme",
  refreshFailedAt: null,
  createdAt: CONNECTED_AT,
  updatedAt: CONNECTED_AT,
  installedByMember: { user: { name: "Bruno St John" } },
};

describe("isIntegrationLive", () => {
  it("is live only for an active row that still refreshes", () => {
    expect(isIntegrationLive(CONNECTED)).toBe(true);
    expect(isIntegrationLive(null)).toBe(false);
    expect(isIntegrationLive({ ...CONNECTED, refreshFailedAt: FAILED_AT })).toBe(false);
    expect(isIntegrationLive({ ...CONNECTED, status: "Revoked" })).toBe(false);
  });
});

describe("integrationTone", () => {
  it("reads a refresh failure as failed and a suspension as neutral", () => {
    expect(integrationTone(CONNECTED)).toBe("live");
    expect(integrationTone(null)).toBe("neutral");
    expect(integrationTone({ ...CONNECTED, refreshFailedAt: FAILED_AT })).toBe("failed");
    expect(integrationTone({ ...CONNECTED, status: "Suspended" })).toBe("neutral");
    expect(integrationTone({ ...CONNECTED, status: "Revoked" })).toBe("neutral");
  });
});

describe("integrationDirectoryDetail", () => {
  it("describes the provider when nothing is connected", () => {
    expect(
      integrationDirectoryDetail({ description: DESCRIPTION, row: null, circleCount: 0 }),
    ).toBe(DESCRIPTION);
  });

  it("names the account, the date and the circles using it", () => {
    expect(
      integrationDirectoryDetail({ description: DESCRIPTION, row: CONNECTED, circleCount: 3 }),
    ).toBe("Connected as Acme since 12 Sept 2026, used by 3 circles");
  });

  it("drops the used-by clause at zero and singularises it at one", () => {
    expect(
      integrationDirectoryDetail({ description: DESCRIPTION, row: CONNECTED, circleCount: 0 }),
    ).toBe("Connected as Acme since 12 Sept 2026");
    expect(
      integrationDirectoryDetail({ description: DESCRIPTION, row: CONNECTED, circleCount: 1 }),
    ).toBe("Connected as Acme since 12 Sept 2026, used by 1 circle");
  });

  it("drops the account clause when the row has no label", () => {
    expect(
      integrationDirectoryDetail({
        description: DESCRIPTION,
        row: { ...CONNECTED, accountLabel: null },
        circleCount: 0,
      }),
    ).toBe("Connected since 12 Sept 2026");
  });

  it("reports lost access, suspension and revocation", () => {
    expect(
      integrationDirectoryDetail({
        description: DESCRIPTION,
        row: { ...CONNECTED, refreshFailedAt: FAILED_AT },
        circleCount: 2,
      }),
    ).toBe("Reintersect lost access on 20 Sept 2026");
    expect(
      integrationDirectoryDetail({
        description: DESCRIPTION,
        row: { ...CONNECTED, status: "Suspended" },
        circleCount: 2,
      }),
    ).toBe("Suspended");
    expect(
      integrationDirectoryDetail({
        description: DESCRIPTION,
        row: { ...CONNECTED, status: "Revoked" },
        circleCount: 2,
      }),
    ).toBe("Revoked");
  });
});

describe("integrationHeaderFacts", () => {
  it("names the account, the member who installed it and the date", () => {
    expect(integrationHeaderFacts({ description: DESCRIPTION, row: CONNECTED })).toBe(
      "Connected as Acme by Bruno St John since 12 Sept 2026",
    );
  });

  it("drops each clause the row cannot supply", () => {
    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, accountLabel: null, installedByMember: null },
      }),
    ).toBe("Connected since 12 Sept 2026");
  });

  it("drops an account label that only repeats the provider name", () => {
    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, provider: "Granola", accountLabel: "Granola" },
      }),
    ).toBe("Connected by Bruno St John since 12 Sept 2026");
  });

  it("adds the Granola delivery mode when the metadata carries it", () => {
    const instant = {
      granola: { webhookRegistered: true, webhookReason: null, lastDeliveryAt: null },
    };
    const polling = {
      granola: { webhookRegistered: false, webhookReason: "plan", lastDeliveryAt: null },
    };

    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, metadata: instant },
      }),
    ).toBe("Connected as Acme by Bruno St John since 12 Sept 2026, instant sync on");
    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, metadata: polling },
      }),
    ).toBe("Connected as Acme by Bruno St John since 12 Sept 2026, checking every 10 minutes");
  });

  it("survives a row without the installing member relation", () => {
    const { installedByMember: _installedByMember, ...withoutMember } = CONNECTED;

    expect(integrationHeaderFacts({ description: DESCRIPTION, row: withoutMember })).toBe(
      "Connected as Acme since 12 Sept 2026",
    );
  });

  it("dates a suspension and reports a revocation plainly", () => {
    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, status: "Suspended", updatedAt: FAILED_AT },
      }),
    ).toBe("Suspended on 20 Sept 2026");
    expect(
      integrationHeaderFacts({
        description: DESCRIPTION,
        row: { ...CONNECTED, status: "Revoked" },
      }),
    ).toBe("Revoked");
  });

  it("describes the provider when nothing is connected", () => {
    expect(integrationHeaderFacts({ description: DESCRIPTION, row: null })).toBe(DESCRIPTION);
  });
});
