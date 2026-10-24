import { describe, expect, it } from "vitest";
import {
  inactiveNoteText,
  integrationBlockAppFields,
  integrationBlockInactiveReason,
} from "./appState.ts";

const APP = { name: "Smoke Poll", system: false, archivedAt: null };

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
        {
          iconUrl: "https://cdn.test/smoke.png",
          iconSrcset: "https://cdn.test/smoke.png__v/w64.webp 64w",
          iconTransformedAt: 1,
        },
      ),
    ).toEqual({
      attribution: {
        name: "Smoke Poll",
        system: false,
        iconUrl: "https://cdn.test/smoke.png",
        iconSrcset: "https://cdn.test/smoke.png__v/w64.webp 64w",
        iconTransformedAt: 1,
      },
      readOnly: true,
      inactive: "uninstalled",
    });
  });

  it("leaves a live block interactive and skips what it doesn't know", () => {
    expect(integrationBlockAppFields({ install: { status: "Active" }, app: APP }, {})).toEqual({
      attribution: { name: "Smoke Poll", system: false },
    });
    expect(integrationBlockAppFields({ install: { status: "Active" } }, {})).toEqual({});
  });

  it("flags the hidden system app's blocks so the frame can drop their attribution", () => {
    expect(
      integrationBlockAppFields(
        { install: { status: "Active" }, app: { name: "Reintersect", system: true } },
        {},
      ),
    ).toStrictEqual({ attribution: { name: "Reintersect", system: true } });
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
