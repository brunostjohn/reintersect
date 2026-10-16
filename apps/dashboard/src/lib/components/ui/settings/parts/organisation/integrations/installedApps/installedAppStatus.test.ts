import type { InstallStatusRow } from "./types";
import { describe, expect, it } from "vitest";
import {
  installedAppFacts,
  installedAppRowDetail,
  installedAppStateOf,
} from "./installedAppStatus";

const INSTALLED_AT = Date.UTC(2026, 9, 3, 9, 0, 0);
const PAUSED_AT = Date.UTC(2026, 9, 4, 9, 0, 0);

const ROW: InstallStatusRow = {
  status: "Active",
  createdAt: INSTALLED_AT,
  deliveryDisabledAt: null,
  version: { number: 4 },
  installedByMember: { user: { name: "Ana Ruiz" } },
};

const rowOf = (overrides: Partial<InstallStatusRow> = {}): InstallStatusRow => ({
  ...ROW,
  ...overrides,
});

describe("installedAppStateOf", () => {
  it("puts reconsent first, then retirement, then paused events", () => {
    expect(installedAppStateOf(rowOf())).toBe("active");
    expect(installedAppStateOf(rowOf({ status: "AwaitingReconsent" }))).toBe("needsReview");
    expect(installedAppStateOf(rowOf({ status: "Suspended", deliveryDisabledAt: PAUSED_AT }))).toBe(
      "retired",
    );
    expect(installedAppStateOf(rowOf({ deliveryDisabledAt: PAUSED_AT }))).toBe("eventsPaused");
  });
});

describe("installedAppRowDetail", () => {
  it("names the version and install date", () => {
    expect(installedAppRowDetail(rowOf())).toBe("Version 4, installed on 03 Oct 2026");
  });

  it("calls out a pending review and paused events", () => {
    expect(installedAppRowDetail(rowOf({ status: "AwaitingReconsent" }))).toBe(
      "Needs review: a new version asks for more access",
    );
    expect(installedAppRowDetail(rowOf({ deliveryDisabledAt: PAUSED_AT }))).toBe(
      "Events paused since 04 Oct 2026",
    );
  });
});

describe("installedAppFacts", () => {
  it("adds who installed it", () => {
    expect(installedAppFacts(rowOf())).toBe("Version 4, installed on 03 Oct 2026 by Ana Ruiz");
    expect(installedAppFacts(rowOf({ installedByMember: undefined, version: undefined }))).toBe(
      "Installed on 03 Oct 2026",
    );
  });
});
