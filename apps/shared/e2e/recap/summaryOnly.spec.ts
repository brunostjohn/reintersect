import { expect, test } from "@playwright/test";
import { transcriptOrChatRequests } from "$e2e/fixtures/recapPage";
import {
  chatMessageId,
  READY_RECAP_TOKEN,
  READY_SUMMARY_HEADLINE,
  RECAP_CIRCLE_NAME,
  recapPath,
  SEEDED_TRANSCRIPT_AND_CHAT,
} from "$e2e/fixtures/shareData";

const BACKEND_PROXY_PATH = "/__api";

const PUBLIC_RECAP_FIELDS = [
  "call",
  "participants",
  "probableRefs",
  "summary",
  "viewerParticipantIds",
];

const PUBLIC_CALL_FIELDS = [
  "degraded",
  "degradedGapMinutes",
  "durationSeconds",
  "endedAt",
  "startedAt",
  "title",
  "workspaceLogo",
  "workspaceLogoTransformedAt",
  "workspaceName",
];

const VISITS = [
  ["a plain link", ""],
  ["an old transcript permalink", "?segment=3"],
  ["an old chat permalink", `?message=${chatMessageId(2)}`],
] as const;

test.describe("summary-only share page", () => {
  for (const [name, search] of VISITS) {
    test(`shows ${name} the summary and never asks for the transcript or chat`, async ({
      page,
    }) => {
      const requested = transcriptOrChatRequests(page);

      await page.goto(`${recapPath(READY_RECAP_TOKEN)}${search}`, { waitUntil: "networkidle" });
      await expect(page.getByText(READY_SUMMARY_HEADLINE, { exact: true })).toBeVisible();

      const shown = await page.locator("body").innerText();

      expect(SEEDED_TRANSCRIPT_AND_CHAT.filter((text) => shown.includes(text))).toEqual([]);
      expect(shown).not.toContain(RECAP_CIRCLE_NAME);
      expect(requested).toEqual([]);
    });
  }

  test("serves the summary chrome, no circle and no transcript or chat path", async ({
    request,
  }) => {
    const recap = `${BACKEND_PROXY_PATH}/call-recap/${READY_RECAP_TOKEN}`;

    const chrome = await request.get(recap);
    const served = await chrome.json();
    const lists = await Promise.all(
      [`${recap}/segments?limit=50`, `${recap}/chat?limit=50`].map((path) => request.get(path)),
    );
    const listBodies = await Promise.all(lists.map((response) => response.text()));

    expect(chrome.status()).toBe(200);
    expect(Object.keys(served).sort()).toEqual(PUBLIC_RECAP_FIELDS);
    expect(Object.keys(served.call).sort()).toEqual(PUBLIC_CALL_FIELDS);
    expect(JSON.stringify(served)).not.toContain(RECAP_CIRCLE_NAME);
    expect(lists.map((response) => response.status())).toEqual([404, 404]);
    expect(
      SEEDED_TRANSCRIPT_AND_CHAT.filter((text) => listBodies.some((body) => body.includes(text))),
    ).toEqual([]);
  });
});
