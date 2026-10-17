import { describe, expect, it } from "vitest";
import {
  inactiveNoteText,
  integrationBlockAppFields,
  integrationBlockInactiveReason,
} from "./appState.ts";

const APP = { name: "Smoke Poll", archivedAt: null };

describe("integrationBlockInactiveReason", () => {
  it("calls a revoked install uninstalled and a suspended or archived app retired", () => {
    expect(integrationBlockInactiveReason({ install: { status: "Revoked" }, app: APP })).toBe(
      "uninstalled",
    );
    expect(integrationBlockInactiveReason({ install: { status: "Suspended" }, app: APP })).toBe(
      "retired",
    );
    expect(
      integrationBlockInactiveReason({
        install: { status: "Active" },
        app: { ...APP, archivedAt: 1 },
      }),
    ).toBe("retired");
    expect(
      integrationBlockInactiveReason({
        install: { status: "Revoked" },
        app: { ...APP, archivedAt: 1 },
      }),
    ).toBe("uninstalled");
  });

  it("keeps live installs and rows without install data interactive", () => {
    expect(integrationBlockInactiveReason({ install: { status: "Active" }, app: APP })).toBe(
      undefined,
    );
    expect(
      integrationBlockInactiveReason({ install: { status: "AwaitingReconsent" }, app: APP }),
    ).toBe(undefined);
    expect(integrationBlockInactiveReason({})).toBe(undefined);
  });
});

describe("integrationBlockAppFields", () => {
  it("attributes the block to its app even after the app is gone, and freezes it", () => {
    expect(
      integrationBlockAppFields(
        { install: { status: "Revoked" }, app: APP },
        "https://cdn.test/smoke.png",
      ),
    ).toEqual({
      attribution: { name: "Smoke Poll", iconUrl: "https://cdn.test/smoke.png" },
      readOnly: true,
      inactive: "uninstalled",
    });
  });

  it("leaves a live block interactive and skips what it doesn't know", () => {
    expect(
      integrationBlockAppFields({ install: { status: "Active" }, app: APP }, undefined),
    ).toEqual({ attribution: { name: "Smoke Poll" } });
    expect(integrationBlockAppFields({ install: { status: "Active" } }, undefined)).toEqual({});
  });
});

describe("inactiveNoteText", () => {
  it("names the app when it can", () => {
    expect(inactiveNoteText({ reason: "uninstalled", app: "Smoke Poll" })).toBe(
      "Smoke Poll was uninstalled",
    );
    expect(inactiveNoteText({ reason: "retired", app: "Smoke Poll" })).toBe(
      "Smoke Poll was retired by its developer",
    );
    expect(inactiveNoteText({ reason: "uninstalled", app: undefined })).toBe(
      "This app was uninstalled",
    );
  });
});
