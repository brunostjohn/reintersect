import { describe, expect, it } from "vitest";
import { importFailureDetail, importFailureRecovery } from "./failureCopy";

describe("importFailureDetail", () => {
  it("says the choices are saved and a retry finishes the circles", () => {
    expect(importFailureDetail({ stage: "circles", messages: 0 })).toBe(
      "Your circle choices are saved. Try again to finish creating your circles.",
    );
  });

  it("reports what came over before a later stage stopped", () => {
    expect(importFailureDetail({ stage: "messages", messages: 320 })).toBe(
      "320 messages came over before it stopped. They stay in your circles.",
    );
    expect(importFailureDetail({ stage: "files", messages: 0 })).toBe(
      "Your circles and invites stay as they are.",
    );
  });
});

describe("importFailureRecovery", () => {
  it.each([
    ["botRemoved", "addBot"],
    ["missingPermissions", "addBot"],
    ["authRevoked", "addBot"],
    ["exportMarkdownRendered", "uploadExport"],
    ["exportInvalid", "uploadExport"],
    ["providerUnavailable", "retry"],
    [null, "retry"],
  ] as const)("recovers a Discord %s failure with %s", (code, recovery) => {
    expect(importFailureRecovery({ code, provider: "discord" })).toBe(recovery);
  });

  it("reconnects Slack when its access went away and retries the rest", () => {
    expect(importFailureRecovery({ code: "authRevoked", provider: "slack" })).toBe(
      "reconnectSlack",
    );
    expect(importFailureRecovery({ code: "scopeMissing", provider: "slack" })).toBe(
      "reconnectSlack",
    );
    expect(importFailureRecovery({ code: "exportInvalid", provider: "slack" })).toBe("retry");
  });
});
