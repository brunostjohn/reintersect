import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import recapCopy from "@reintersect/copy/messages/en/calls-recap.json" with { type: "json" };
import rsvpCopy from "@reintersect/copy/messages/en/calls-rsvp.json" with { type: "json" };
import {
  RECAP_CIRCLE_NAME,
  RSVP_CALENDAR_TOKEN,
  RSVP_CALL_TITLE,
  RSVP_ONE_CLICK_TOKEN,
  rsvpPath,
} from "$e2e/fixtures/shareData";

const GOOGLE_CALENDAR_TEMPLATE =
  /^https:\/\/calendar\.google\.com\/calendar\/render\?(?:[^#]*&)?action=TEMPLATE(?:&|$)/u;

test.describe("guest RSVP", () => {
  test("records a one-click answer from the invite email", async ({ page }) => {
    const going = page.getByRole("button", { name: recapCopy.calls_recap_rsvp_going, exact: true });

    await page.goto(`${rsvpPath(RSVP_ONE_CLICK_TOKEN)}?choice=going`);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(RSVP_CALL_TITLE);
    await expect(page.getByText(rsvpCopy.calls_rsvp_recorded_going)).toBeVisible();
    await expect(going).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp(`${rsvpPath(RSVP_ONE_CLICK_TOKEN)}$`, "u"));

    await page.reload();

    await expect(going).toHaveAttribute("aria-pressed", "true");
  });

  test("shows a guest the call's title and never its circle", async ({ page }) => {
    await page.goto(rsvpPath(RSVP_CALENDAR_TOKEN));

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(RSVP_CALL_TITLE);
    await expect(page.getByText(RECAP_CIRCLE_NAME)).toHaveCount(0);
  });

  test("adds the invite to a calendar", async ({ page }) => {
    await page.goto(rsvpPath(RSVP_CALENDAR_TOKEN));
    await expect(async () => {
      await page.getByRole("button", { name: rsvpCopy.calls_rsvp_calendar_add }).click();
      await expect(page.getByRole("menu")).toBeVisible({ timeout: 1000 });
    }).toPass();

    const ics = page.getByRole("menuitem", { name: rsvpCopy.calls_rsvp_calendar_ics });
    const google = page.getByRole("menuitem", { name: rsvpCopy.calls_rsvp_calendar_google });

    await expect(google).toHaveAttribute("href", GOOGLE_CALENDAR_TEMPLATE);
    await expect(ics).toHaveAttribute(
      "href",
      new RegExp(`${rsvpPath(RSVP_CALENDAR_TOKEN)}/invite\\.ics$`, "u"),
    );

    const downloaded = page.waitForEvent("download");

    await ics.click();

    const download = await downloaded;
    const calendar = await readFile(await download.path(), "utf8");

    expect(download.suggestedFilename()).toBe("invite.ics");
    expect(calendar).toContain("BEGIN:VCALENDAR");
    expect(calendar).toContain(RSVP_CALL_TITLE);
  });

  test("opens the calendar menu from the keyboard and returns focus on Escape", async ({
    page,
  }) => {
    const trigger = page.getByRole("button", { name: rsvpCopy.calls_rsvp_calendar_add });

    await page.goto(rsvpPath(RSVP_CALENDAR_TOKEN));
    await expect(async () => {
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menu")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(
      page.getByRole("menuitem", { name: rsvpCopy.calls_rsvp_calendar_ics }),
    ).toBeFocused();

    await page.keyboard.press("ArrowDown");

    await expect(
      page.getByRole("menuitem", { name: rsvpCopy.calls_rsvp_calendar_google }),
    ).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("menu")).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});
