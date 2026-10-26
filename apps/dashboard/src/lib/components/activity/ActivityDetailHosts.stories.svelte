<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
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
  import {
    APP_CONVERSATION_TITLE,
    APP_STREAM_GONE_ID,
    APP_STREAM_ID,
    APP_STREAM_REVOKED_ID,
    INTEGRATION_BACK_ID,
    INTEGRATION_GONE_ID,
    INTEGRATION_KEY_ID,
    INTEGRATION_LOST_ID,
  } from "./activityIntegrationStoryFixtures";
  import {
    PUBLISH_APP_NAME,
    PUBLISH_DECIDED_ID,
    PUBLISH_FAILED_ID,
    PUBLISH_LOADING_ID,
    PUBLISH_MISSING_ID,
    PUBLISH_READY_ID,
    PUBLISH_REVIEW_ID,
    PUBLISH_WAITING_ID,
  } from "./activityPublishStoryFixtures";
  import {
    MOVE_FAILED_ID,
    MOVE_LOADING_ID,
    MOVE_MISSING_ID,
    MOVE_MOVED_ID,
    MOVE_REQUEST_ID,
  } from "./activitySubjectStoryFixtures";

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

  const offers =
    (kind: string, labels: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await waitFor(() => expect(actionsOf(pane)).toEqual(labels), SETTLE);
    };

  const handledAs =
    (kind: string, note: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await waitFor(
        () => expect(pane.querySelector("[data-cta-handled]")?.textContent).toContain(note),
        SETTLE,
      );
    };

  const moveShowsTheMessages = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "moveRequest", "ready");

    expect(actionsOf(pane)).toEqual([m.dm_extras_move_approve(), m.dm_extras_move_decline()]);
    expect(pane.querySelector("[data-cta-move-preview]")?.textContent).toContain(
      "exhausting the pool",
    );
  };

  const publishApprovesInPlace = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "appPublishRequest", "ready");

    await userEvent.click(
      await within(pane).findByRole("button", { name: m.apps_install_publish_approve() }),
    );
    await waitFor(
      () =>
        expect(pane.querySelector("[data-cta-handled]")?.textContent).toContain(
          m.apps_install_publish_approved_title({ app: PUBLISH_APP_NAME }),
        ),
      SETTLE,
    );
  };

  const reconnectIsALink = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "integration", "ready");
    const reconnect = within(pane).getByRole("link", { name: m.activity_integration_reconnect() });

    expect(reconnect.getAttribute("href")).toBe("/settings/workspace/integrations/granola");
  };

  const appShowsItsLatest = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "appStream", "ready");

    await waitFor(
      () =>
        expect(pane.querySelector("[data-cta-app-latest]")?.textContent).toContain(
          APP_CONVERSATION_TITLE,
        ),
      SETTLE,
    );
    expect(
      within(pane).getByRole("link", { name: m.activity_open_app() }).getAttribute("href"),
    ).toContain("app-streams?stream=stream-launchpad");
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

<Story
  name="Move request: approve or decline"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={DESKTOP}
  play={moveShowsTheMessages}
/>

<Story
  name="Move request: already moved"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(MOVE_MOVED_ID)}
  globals={DESKTOP}
  play={handledAs("moveRequest", m.dm_extras_move_request_moved())}
/>

<Story
  name="Move request: phone"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={PHONE}
  play={moveShowsTheMessages}
/>

<Story
  name="Move request: loading"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(MOVE_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "loading")}
/>

<Story
  name="Move request: couldn't load"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(MOVE_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "failed")}
/>

<Story
  name="Move request: no longer available"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(MOVE_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "missing")}
/>

<Story
  name="Publish request: publish in place"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_READY_ID)}
  globals={DESKTOP}
  play={publishApprovesInPlace}
/>

<Story
  name="Publish request: new access needs a review"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(PUBLISH_REVIEW_ID)}
  globals={DESKTOP}
  play={offers("appPublishRequest", [m.activity_publish_review()])}
/>

<Story
  name="Publish request: another admin published it"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_DECIDED_ID)}
  globals={DESKTOP}
  play={handledAs(
    "appPublishRequest",
    m.apps_install_publish_approved_title({ app: PUBLISH_APP_NAME }),
  )}
/>

<Story
  name="Publish request: waiting for an admin"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_WAITING_ID)}
  globals={DESKTOP}
  play={handledAs("appPublishRequest", m.activity_publish_waiting())}
/>

<Story
  name="Publish request: loading"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "loading")}
/>

<Story
  name="Publish request: couldn't load"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "failed")}
/>

<Story
  name="Publish request: no longer available"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(PUBLISH_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "missing")}
/>

<Story
  name="Integration: reconnect"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={offers("integration", [m.activity_integration_reconnect(), m.activity_integration_settings()])}
/>

<Story
  name="Integration: reconnect with an API key"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(INTEGRATION_KEY_ID)}
  globals={DESKTOP}
  play={reconnectIsALink}
/>

<Story
  name="Integration: already reconnected"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(INTEGRATION_BACK_ID)}
  globals={DESKTOP}
  play={handledAs("integration", m.activity_integration_reconnected())}
/>

<Story
  name="Integration: loading"
  args={{ state: "subjects", theme: "dark", detailState: "loading" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "loading")}
/>

<Story
  name="Integration: couldn't load"
  args={{ state: "subjects", theme: "dark", detailState: "failed" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "failed")}
/>

<Story
  name="Integration: no longer connected"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(INTEGRATION_GONE_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "missing")}
/>

<Story
  name="App: latest activity"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={appShowsItsLatest}
/>

<Story
  name="App: phone"
  args={{ state: "subjects", theme: "light" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={PHONE}
  play={appShowsItsLatest}
/>

<Story
  name="App: disconnected"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(APP_STREAM_REVOKED_ID)}
  globals={DESKTOP}
  play={handledAs("appStream", m.activity_app_stream_revoked())}
/>

<Story
  name="App: loading"
  args={{ state: "subjects", theme: "dark", detailState: "loading" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "loading")}
/>

<Story
  name="App: couldn't load"
  args={{ state: "subjects", theme: "dark", detailState: "failed" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "failed")}
/>

<Story
  name="App: no longer available"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atItem(APP_STREAM_GONE_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "missing")}
/>
