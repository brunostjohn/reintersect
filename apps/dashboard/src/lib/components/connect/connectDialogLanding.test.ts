import { describe, expect, it } from "vitest";
import {
  hasConnectDialog,
  withConnectDialog,
  withoutConnectDialog,
} from "$lib/components/connect/connectDialogLanding";

describe("connect dialog landing parameter", () => {
  it("adds, detects and removes the one-shot parameter", () => {
    const landed = new URL(
      withConnectDialog("/settings/circle/acme/connections"),
      "https://app.test",
    );

    expect(landed.pathname).toBe("/settings/circle/acme/connections");
    expect(hasConnectDialog(landed)).toBe(true);
    expect(hasConnectDialog(withoutConnectDialog(landed))).toBe(false);
  });

  it("ignores other values and keeps other parameters when dismissing", () => {
    const url = new URL("https://app.test/settings/circle/acme/connections?connect=new&tab=all");

    expect(hasConnectDialog(new URL("https://app.test/?connect=1"))).toBe(false);
    expect(withoutConnectDialog(url).search).toBe("?tab=all");
  });
});
