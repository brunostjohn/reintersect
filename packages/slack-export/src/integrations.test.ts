import type { SlackIntegrationLog } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { detectIntegrations } from "./integrations.ts";

const log = (overrides: Partial<SlackIntegrationLog>): SlackIntegrationLog => ({
  appId: null,
  appType: null,
  serviceId: null,
  serviceType: null,
  changeType: "added",
  date: null,
  userName: null,
  ...overrides,
});

describe("detectIntegrations", () => {
  it("matches bot names to connectable apps, deduped by slug and ordered by name", () => {
    expect(
      detectIntegrations({
        botNames: ["Linear", "GitHub Enterprise", "Jira Cloud", "linear", "Deploy Bot", "Leverage"],
        integrationLogs: [],
      }),
    ).toEqual([
      { slug: "github", name: "GitHub", source: "bot" },
      { slug: "jira", name: "Jira", source: "bot" },
      { slug: "linear", name: "Linear", source: "bot" },
    ]);
  });

  it("normalises punctuation, spacing and multi word names", () => {
    expect(
      detectIntegrations({
        botNames: ["monday.com", "Pager Duty", "google_drive", "Google Calendar for Slack"],
        integrationLogs: [],
      }),
    ).toEqual([
      { slug: "googlecalendar", name: "Google Calendar", source: "bot" },
      { slug: "googledrive", name: "Google Drive", source: "bot" },
      { slug: "monday", name: "monday.com", source: "bot" },
      { slug: "pagerduty", name: "PagerDuty", source: "bot" },
    ]);
  });

  it("counts a logged app only when its latest change is not a removal", () => {
    expect(
      detectIntegrations({
        botNames: [],
        integrationLogs: [
          log({ appId: "A1", appType: "Notion", date: new Date(1000) }),
          log({ appId: "A1", appType: "Notion", changeType: "removed", date: new Date(2000) }),
          log({ appId: "A2", appType: "Figma", changeType: "removed", date: new Date(1000) }),
          log({ appId: "A2", appType: "Figma", changeType: "added", date: new Date(3000) }),
          log({ serviceId: "9", serviceType: "Zoom", changeType: "expanded" }),
          log({ serviceId: "10", serviceType: "Trello", changeType: "disabled" }),
          log({ appId: "A3", appType: "Unknown Tool" }),
        ],
      }),
    ).toEqual([
      { slug: "figma", name: "Figma", source: "log" },
      { slug: "zoom", name: "Zoom", source: "log" },
    ]);
  });

  it("keeps the bot detection when a log names the same app", () => {
    expect(
      detectIntegrations({
        botNames: ["Sentry"],
        integrationLogs: [log({ appId: "A1", appType: "Sentry" })],
      }),
    ).toEqual([{ slug: "sentry", name: "Sentry", source: "bot" }]);
  });
});
