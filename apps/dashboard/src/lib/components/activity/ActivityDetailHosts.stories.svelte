<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import { circleRow } from "$lib/components/circleChat/pane/paneStoryViews";
  import ActivitySurfacePlayground from "./ActivitySurfacePlayground.svelte";
  import {
    CALL_CANCELLED_ID,
    CALL_FAILED_ID,
    CALL_LATER_ID,
    CALL_LIVE_ID,
    CALL_LOADING_ID,
    CALL_MISSING_ID,
    CALL_RECAP_ID,
    CALL_SOON_ID,
    CALL_WORKING_ID,
    CIRCLE_ADDED_ID,
    CIRCLE_DESCRIPTION,
    CIRCLE_FAILED_ID,
    CIRCLE_LOADING_ID,
    CIRCLE_MISSING_ID,
  } from "./activityCtaStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Detail hosts",
    component: ActivitySurfacePlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          desktop1280: {
            name: "Desktop 1280 x 900",
            styles: { width: "1280px", height: "900px" },
            type: "desktop",
          },
        },
      },
    },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const DESKTOP = { viewport: { value: "desktop1280", isRotated: false } };
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 6000 };

  const atItem = (id: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/activity?item=${id}`) } },
    },
  });

  const paneOf = (canvasElement: HTMLElement, kind: string, status: string) =>
    waitFor(() => {
      const pane = canvasElement.querySelector<HTMLElement>(
        `[data-activity-live="${kind}"][data-activity-cta="${status}"]`,
      );

      expect(pane).not.toBeNull();

      return pane as HTMLElement;
    }, SETTLE);

  const circleShowsWhoAddedYou = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "circle", "ready");

    await waitFor(
      () =>
        expect(pane.querySelector("[data-cta-facts]")?.textContent).toContain(
          m.activity_circle_members({ count: circleRow.teamMembers.length }),
        ),
      SETTLE,
    );
    expect(pane.textContent).toContain(m.activity_circle_added_by({ name: "Fabia" }));
    expect(pane.querySelector("[data-cta-description]")?.textContent).toContain(CIRCLE_DESCRIPTION);
    expect(pane.querySelector("[data-activity-preview]")).toBeNull();
  };

  const statusIs =
    (kind: string, status: string) =>
    async ({ canvasElement }: PlayContext) => {
      await paneOf(canvasElement, kind, status);
    };

  const circleStatusIs = (status: string) => statusIs("circle", status);

  const actionsOf = (pane: HTMLElement) =>
    [...pane.querySelectorAll<HTMLElement>("[data-cta-actions] a, [data-cta-actions] button")].map(
      (action) => action.textContent?.trim(),
    );

  const callOffers =
    (labels: ReadonlyArray<string>, fact?: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "call", "ready");

      expect(actionsOf(pane)).toEqual(labels);
      if (fact) expect(pane.querySelector("[data-cta-facts]")?.textContent).toContain(fact);
    };

  const callIsHandled =
    (note: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "call", "ready");

      expect(pane.querySelector("[data-cta-handled]")?.textContent).toContain(note);
      expect(pane.querySelector("[data-cta-actions]")).toBeNull();
    };
</script>

<Story
  name="Circle: added by someone"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={DESKTOP}
  play={circleShowsWhoAddedYou}
/>

<Story
  name="Circle: added by someone, phone"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={PHONE}
  play={circleShowsWhoAddedYou}
/>

<Story
  name="Circle: loading"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CIRCLE_LOADING_ID)}
  globals={DESKTOP}
  play={circleStatusIs("loading")}
/>

<Story
  name="Circle: couldn't load"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CIRCLE_FAILED_ID)}
  globals={DESKTOP}
  play={circleStatusIs("failed")}
/>

<Story
  name="Circle: no longer available"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CIRCLE_MISSING_ID)}
  globals={DESKTOP}
  play={circleStatusIs("missing")}
/>

<Story
  name="Call: live now"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_LIVE_ID)}
  globals={DESKTOP}
  play={callOffers([m.calls_action_join()], m.activity_call_live_now())}
/>

<Story
  name="Call: starts soon"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(CALL_SOON_ID)}
  globals={DESKTOP}
  play={callOffers([m.calls_action_join()])}
/>

<Story
  name="Call: later, not joinable yet"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_LATER_ID)}
  globals={DESKTOP}
  play={callOffers([])}
/>

<Story
  name="Call: recap to send"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_RECAP_ID)}
  globals={DESKTOP}
  play={callOffers([m.activity_call_send_recap(), m.activity_call_read_summary()])}
/>

<Story
  name="Call: summary on its way"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_WORKING_ID)}
  globals={DESKTOP}
  play={callIsHandled(m.activity_call_summary_pending())}
/>

<Story
  name="Call: cancelled"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_CANCELLED_ID)}
  globals={DESKTOP}
  play={callIsHandled(m.calls_not_joinable_cancelled({ noun: "meeting" }))}
/>

<Story
  name="Call: phone"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(CALL_LIVE_ID)}
  globals={PHONE}
  play={callOffers([m.calls_action_join()])}
/>

<Story
  name="Call: loading"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("call", "loading")}
/>

<Story
  name="Call: couldn't load"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("call", "failed")}
/>

<Story
  name="Call: no longer available"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(CALL_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("call", "missing")}
/>
