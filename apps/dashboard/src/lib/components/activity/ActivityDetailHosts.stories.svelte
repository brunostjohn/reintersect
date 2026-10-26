<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { circleRow } from "$lib/components/circleChat/pane/paneStoryViews";
  import ActivitySurfacePlayground from "./ActivitySurfacePlayground.svelte";
  import {
    CALL_AGENDA_ID,
    CALL_BARE_ID,
    CALL_CANCELLED_ID,
    CALL_CHAT_ID,
    CALL_DM_ID,
    CALL_FAILED_ID,
    CALL_INVITED_ID,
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
    CIRCLE_QUIET_ID,
  } from "./activityCtaStoryFixtures";
  import {
    APP_CONVERSATION_TITLE,
    APP_EARLIER_EVENT_TEXT,
    APP_EVENT_TEXT,
    APP_STREAM_EMPTY_ID,
    APP_STREAM_EVENT_GONE_ID,
    APP_STREAM_GONE_ID,
    APP_STREAM_ID,
    APP_STREAM_NAME,
    APP_STREAM_QUIET_ID,
    APP_STREAM_REVOKED_ID,
    INTEGRATION_BACK_ID,
    INTEGRATION_GONE_ID,
    INTEGRATION_KEY_ID,
    INTEGRATION_LOST_ID,
    MODEL_ACCOUNT_BACK_ID,
    MODEL_ACCOUNT_GONE_ID,
    MODEL_ACCOUNT_LOST_ID,
    MODEL_ACCOUNT_SHARED_ID,
  } from "./activityIntegrationStoryFixtures";
  import {
    POST_FEED_BODY,
    POST_FEED_ID,
    POST_FEED_MISSING_ID,
    POST_FEED_TITLE,
  } from "./activityPostStoryFixtures";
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
    MOVE_DELETED_ID,
    MOVE_EMPTY_ID,
    MOVE_FAILED_ID,
    MOVE_LOADING_ID,
    MOVE_MISSING_ID,
    MOVE_MOVED_ID,
    MOVE_PARTIAL_ID,
    MOVE_REQUEST_ID,
    PROMISE_DONE_ID,
    PROMISE_FOLLOW_UP_ID,
    PROMISE_NO_LINK_ID,
    PROMISE_OPEN_ID,
    PROMISE_OVERDUE_ID,
    PROMISE_REINTERSECT_ID,
    PROMISE_UNLINKED_ID,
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
        expect(pane.querySelector("[data-cta-members]")?.getAttribute("data-cta-members")).toBe(
          String(circleRow.teamMembers.length),
        ),
      SETTLE,
    );
    expect(pane.querySelector("[data-cta-context]")).toBeNull();
    expect(pane.querySelector("[data-cta-actions]")).toBeNull();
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
    await waitFor(
      () =>
        expect(pane.querySelector("[data-cta-source-messages]")?.textContent).toContain(
          "exhausting the pool",
        ),
      SETTLE,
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

  const modelAccountReconnectsAt =
    (href: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "modelAccount", "ready");
      const reconnect = within(pane).getByRole("link", {
        name: m.activity_integration_reconnect(),
      });

      expect(reconnect.getAttribute("href")).toBe(href);
    };

  const reconnectIsALink = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "integration", "ready");
    const reconnect = within(pane).getByRole("link", { name: m.activity_integration_reconnect() });

    expect(reconnect.getAttribute("href")).toBe("/settings/workspace/integrations/granola");
  };

  const postPaneShows =
    (selector: string, text?: string) =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() => {
        const pane = canvasElement.querySelector<HTMLElement>('[data-activity-live="post"]');
        const shown = pane?.querySelector<HTMLElement>(selector);

        expect(pane?.querySelector("h2")?.textContent).toContain(POST_FEED_TITLE);
        expect(shown).not.toBeNull();
        if (text) expect(shown?.textContent).toContain(text);
      }, SETTLE);
    };

  const appShowsItsLatest = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "appStream", "ready");

    await waitFor(() => {
      const latest = pane.querySelector("[data-cta-app-latest]");

      expect(latest).not.toBeNull();
      expect(pane.querySelector("[data-cta-app-thread]")?.textContent).toContain(
        APP_CONVERSATION_TITLE,
      );
      expect(latest?.textContent).not.toContain(APP_CONVERSATION_TITLE);
    }, SETTLE);

    const open = within(pane).getByRole("link", {
      name: m.activity_app_stream_open({ app: APP_STREAM_NAME }),
    });

    expect(open.getAttribute("href")).toContain("stream=stream-launchpad");
  };

  const appShowsItsEvents =
    (highlighted: string | null) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "appStream", "ready");

      await waitFor(() => {
        const source = pane.querySelector<HTMLElement>('[data-cta-source="ready"]');
        const messages = [...(source?.querySelectorAll("[data-cta-source-message]") ?? [])];

        expect(messages.map((message) => message.textContent?.includes(APP_EVENT_TEXT))).toEqual([
          false,
          true,
        ]);
        expect(messages[0]?.textContent).toContain(APP_EARLIER_EVENT_TEXT);
        expect(
          source?.querySelector("[data-highlighted]")?.getAttribute("data-cta-source-message") ??
            null,
        ).toBe(highlighted);
      }, SETTLE);
    };

  const sourceHidden =
    (kind: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await new Promise((settle) => setTimeout(settle, 600));
      expect(pane.querySelector("[data-cta-source]")).toBeNull();
    };

  const callPeopleAre =
    (label: string, people: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "call", "ready");

      await waitFor(() => {
        const section = pane.querySelector<HTMLElement>("[data-cta-people]");

        expect(section?.querySelector("h3")?.textContent?.trim()).toBe(label);
        expect(
          [...(section?.querySelectorAll("[data-cta-person]") ?? [])].map((row) =>
            row.querySelector("span.truncate")?.textContent?.trim(),
          ),
        ).toEqual(people);
      }, SETTLE);
    };

  const sourceIs =
    (kind: string, state: string, text?: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await waitFor(() => {
        const source = pane.querySelector<HTMLElement>(`[data-cta-source="${state}"]`);

        expect(source).not.toBeNull();
        if (text) expect(source?.textContent).toContain(text);
      }, SETTLE);
    };

  const highlightedIs =
    (kind: string, text: string, around?: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await waitFor(() => {
        const source = pane.querySelector<HTMLElement>('[data-cta-source="ready"]');

        expect(
          source?.querySelector("[data-cta-source-message][data-highlighted]")?.textContent,
        ).toContain(text);
        expect(source?.querySelectorAll("[data-cta-source-message]").length).toBeGreaterThan(2);
        if (around) expect(source?.textContent).toContain(around);
      }, SETTLE);
    };

  const opensAs =
    (kind: string, label: string, href: string) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, kind, "ready");

      await waitFor(() => {
        const open = pane.querySelector<HTMLElement>("[data-activity-open]");

        expect(open?.getAttribute("aria-label")).toBe(label);
        expect(open?.getAttribute("href")).toContain(href);
      }, SETTLE);

      const group = pane.querySelector<HTMLElement>("[data-activity-actions]");
      const labels = [...(group?.querySelectorAll<HTMLElement>("a, button") ?? [])].map((action) =>
        action.getAttribute("aria-label"),
      );

      expect(labels[0]).toBe(label);
      expect(labels.at(-1)).toBe(m.activity_delete());
      expect(pane.querySelector("[data-cta-source] a[data-cta-source-open]")).toBeNull();
    };

  const moveSourceIs =
    (
      state: string,
      { count, text, shows }: { count: number | null; text: string; shows?: string },
    ) =>
    async ({ canvasElement }: PlayContext) => {
      const pane = await paneOf(canvasElement, "moveRequest", "ready");

      await waitFor(() => {
        const source = pane.querySelector<HTMLElement>(`[data-cta-source="${state}"]`);

        expect(source?.textContent).toContain(text);
        if (state !== "unavailable") {
          expect(source?.textContent).not.toContain(m.activity_source_unavailable());
        }
        if (shows === "thread")
          expect(source?.querySelector("[data-cta-source-messages]")).toBeTruthy();
        if (shows === "preview") {
          expect(source?.querySelector("[data-cta-move-preview]")).toBeTruthy();
          expect(source?.querySelector("[data-cta-source-messages]")).toBeNull();
        }
      }, SETTLE);
      expect(pane.querySelector("[data-cta-statement]")?.textContent).toContain(
        count === null
          ? m.activity_move_to_circle({ circle: "" }).trim()
          : m.dm_extras_move_request_title_unknown({ count }).split(" ").slice(0, 3).join(" "),
      );
    };

  const promiseShowsWhereItWasMade = async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "promise", "ready");

    await waitFor(() => {
      const highlighted = pane.querySelector("[data-cta-source-message][data-highlighted]");

      expect(highlighted?.textContent).toContain("I'll send you the pricing page copy");
      expect(pane.querySelectorAll("[data-cta-source-message]").length).toBeGreaterThan(2);
    }, SETTLE);
    expect(pane.querySelector("[data-cta-statement]")).toBeNull();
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
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={DESKTOP}
  play={circleShowsWhoAddedYou}
/>

<Story
  name="Circle: added by someone, phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={PHONE}
  play={circleShowsWhoAddedYou}
/>

<Story
  name="Circle: loading"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_LOADING_ID)}
  globals={DESKTOP}
  play={circleStatusIs("loading")}
/>

<Story
  name="Circle: couldn't load"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_FAILED_ID)}
  globals={DESKTOP}
  play={circleStatusIs("failed")}
/>

<Story
  name="Circle: no longer available"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_MISSING_ID)}
  globals={DESKTOP}
  play={circleStatusIs("missing")}
/>

<Story
  name="Call: live now"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_LIVE_ID)}
  globals={DESKTOP}
  play={callOffers([m.calls_action_join()])}
/>

<Story
  name="Call: starts soon"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(CALL_SOON_ID)}
  globals={DESKTOP}
  play={callOffers([m.calls_action_join()])}
/>

<Story
  name="Call: later, not joinable yet"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_LATER_ID)}
  globals={DESKTOP}
  play={callOffers([])}
/>

<Story
  name="Call: recap to send"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_RECAP_ID)}
  globals={DESKTOP}
  play={callOffers([m.activity_call_send_recap(), m.activity_call_read_summary()])}
/>

<Story
  name="Call: summary on its way"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_WORKING_ID)}
  globals={DESKTOP}
  play={callIsHandled(m.activity_call_summary_pending())}
/>

<Story
  name="Call: cancelled"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_CANCELLED_ID)}
  globals={DESKTOP}
  play={callIsHandled(m.calls_not_joinable_cancelled({ noun: "meeting" }))}
/>

<Story
  name="Call: phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(CALL_LIVE_ID)}
  globals={PHONE}
  play={callOffers([m.calls_action_join()])}
/>

<Story
  name="Call: loading"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("call", "loading")}
/>

<Story
  name="Call: couldn't load"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("call", "failed")}
/>

<Story
  name="Call: no longer available"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("call", "missing")}
/>

<Story
  name="Move request: approve or decline"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={DESKTOP}
  play={moveShowsTheMessages}
/>

<Story
  name="Move request: already moved"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_MOVED_ID)}
  globals={DESKTOP}
  play={handledAs("moveRequest", m.dm_extras_move_request_moved())}
/>

<Story
  name="Move request: phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={PHONE}
  play={moveShowsTheMessages}
/>

<Story
  name="Move request: loading"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "loading")}
/>

<Story
  name="Move request: couldn't load"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "failed")}
/>

<Story
  name="Move request: no longer available"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("moveRequest", "missing")}
/>

<Story
  name="Publish request: publish in place"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_READY_ID)}
  globals={DESKTOP}
  play={publishApprovesInPlace}
/>

<Story
  name="Publish request: new access needs a review"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(PUBLISH_REVIEW_ID)}
  globals={DESKTOP}
  play={offers("appPublishRequest", [m.activity_publish_review()])}
/>

<Story
  name="Publish request: another admin published it"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_DECIDED_ID)}
  globals={DESKTOP}
  play={handledAs(
    "appPublishRequest",
    m.apps_install_publish_approved_title({ app: PUBLISH_APP_NAME }),
  )}
/>

<Story
  name="Publish request: waiting for an admin"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_WAITING_ID)}
  globals={DESKTOP}
  play={handledAs("appPublishRequest", m.activity_publish_waiting())}
/>

<Story
  name="Publish request: loading"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_LOADING_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "loading")}
/>

<Story
  name="Publish request: couldn't load"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_FAILED_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "failed")}
/>

<Story
  name="Publish request: no longer available"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PUBLISH_MISSING_ID)}
  globals={DESKTOP}
  play={statusIs("appPublishRequest", "missing")}
/>

<Story
  name="Integration: reconnect"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={offers("integration", [m.activity_integration_reconnect()])}
/>

<Story
  name="Integration: reconnect with an API key"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(INTEGRATION_KEY_ID)}
  globals={DESKTOP}
  play={reconnectIsALink}
/>

<Story
  name="Integration: already reconnected"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(INTEGRATION_BACK_ID)}
  globals={DESKTOP}
  play={handledAs("integration", m.activity_integration_reconnected())}
/>

<Story
  name="Integration: loading"
  args={{ state: "details", theme: "dark", detailState: "loading" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "loading")}
/>

<Story
  name="Integration: couldn't load"
  args={{ state: "details", theme: "dark", detailState: "failed" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "failed")}
/>

<Story
  name="Integration: no longer connected"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(INTEGRATION_GONE_ID)}
  globals={DESKTOP}
  play={statusIs("integration", "missing")}
/>

<Story
  name="Model subscription: reconnect"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MODEL_ACCOUNT_LOST_ID)}
  globals={DESKTOP}
  play={modelAccountReconnectsAt("/settings/workspace/agents")}
/>

<Story
  name="Model subscription: reconnect a shared one"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(MODEL_ACCOUNT_SHARED_ID)}
  globals={DESKTOP}
  play={modelAccountReconnectsAt("/settings/agents")}
/>

<Story
  name="Model subscription: already reconnected"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MODEL_ACCOUNT_BACK_ID)}
  globals={DESKTOP}
  play={handledAs("modelAccount", m.activity_integration_reconnected())}
/>

<Story
  name="Model subscription: loading"
  args={{ state: "details", theme: "dark", detailState: "loading" }}
  parameters={atItem(MODEL_ACCOUNT_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("modelAccount", "loading")}
/>

<Story
  name="Model subscription: couldn't load"
  args={{ state: "details", theme: "dark", detailState: "failed" }}
  parameters={atItem(MODEL_ACCOUNT_LOST_ID)}
  globals={DESKTOP}
  play={statusIs("modelAccount", "failed")}
/>

<Story
  name="Model subscription: no longer connected"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MODEL_ACCOUNT_GONE_ID)}
  globals={DESKTOP}
  play={statusIs("modelAccount", "missing")}
/>

<Story
  name="Feed conversation: the post"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(POST_FEED_ID)}
  globals={DESKTOP}
  play={postPaneShows(".post-body-content", POST_FEED_BODY)}
/>

<Story
  name="Feed conversation: phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(POST_FEED_ID)}
  globals={PHONE}
  play={postPaneShows(".post-body-content", POST_FEED_BODY)}
/>

<Story
  name="Feed conversation: loading"
  args={{ state: "details", theme: "dark", detailState: "loading" }}
  parameters={atItem(POST_FEED_ID)}
  globals={DESKTOP}
  play={postPaneShows("[data-post-skeleton]")}
/>

<Story
  name="Feed conversation: couldn't load"
  args={{ state: "details", theme: "dark", detailState: "failed" }}
  parameters={atItem(POST_FEED_ID)}
  globals={DESKTOP}
  play={postPaneShows("[data-conversation-load-failed]", m.circles_conversation_load_failed())}
/>

<Story
  name="Feed conversation: no longer there"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(POST_FEED_MISSING_ID)}
  globals={DESKTOP}
  play={postPaneShows("[data-conversation-not-found]", m.circles_conversation_not_found())}
/>

<Story
  name="App: latest activity"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={appShowsItsLatest}
/>

<Story
  name="App: phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={PHONE}
  play={appShowsItsLatest}
/>

<Story
  name="App: disconnected"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_REVOKED_ID)}
  globals={DESKTOP}
  play={handledAs("appStream", m.activity_app_stream_revoked())}
/>

<Story
  name="App: loading"
  args={{ state: "details", theme: "dark", detailState: "loading" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "loading")}
/>

<Story
  name="App: couldn't load"
  args={{ state: "details", theme: "dark", detailState: "failed" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "failed")}
/>

<Story
  name="App: no longer available"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_GONE_ID)}
  globals={DESKTOP}
  play={statusIs("appStream", "missing")}
/>

<Story
  name="Source: promise, the DM where it was made"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_OPEN_ID)}
  globals={DESKTOP}
  play={promiseShowsWhereItWasMade}
/>

<Story
  name="Source: promise, long messages"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(PROMISE_DONE_ID)}
  globals={DESKTOP}
  play={sourceIs("promise", "ready", "Thursday's design crit")}
/>

<Story
  name="Source: promise, in circle chat"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_OVERDUE_ID)}
  globals={DESKTOP}
  play={sourceIs("promise", "ready")}
/>

<Story
  name="Source: promise, message deleted"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_REINTERSECT_ID)}
  globals={DESKTOP}
  play={sourceIs("promise", "unavailable", m.activity_source_unavailable())}
/>

<Story
  name="Promise: follow up on theirs"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_FOLLOW_UP_ID)}
  globals={DESKTOP}
  play={async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "promise", "ready");

    await waitFor(() => {
      const group = pane.querySelector<HTMLElement>('[data-promise-actions="followUp"]');

      expect(group?.textContent).toContain(m.activity_open_conversation());
      expect(group?.textContent).toContain(m.activity_mark_followed_up());
      expect(group?.textContent).not.toContain(m.dm_extras_promise_action_done());
    }, SETTLE);
  }}
/>

<Story
  name="Source: promise from a call, no recap yet"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_NO_LINK_ID)}
  globals={DESKTOP}
  play={sourceIs("promise", "unavailable", m.activity_source_no_recap())}
/>

<Story
  name="Source: promise, no link back"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(PROMISE_UNLINKED_ID)}
  globals={DESKTOP}
  play={sourceHidden("promise")}
/>

<Story
  name="Source: promise, phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(PROMISE_OPEN_ID)}
  globals={PHONE}
  play={promiseShowsWhereItWasMade}
/>

<Story
  name="Source: circle, recent conversations and decisions"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={DESKTOP}
  play={sourceIs("circle", "ready", "SDK 0.9 release and changelog")}
/>

<Story
  name="Source: circle, nothing said yet"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_QUIET_ID)}
  globals={DESKTOP}
  play={sourceHidden("circle")}
/>

<Story
  name="Source: call, attendees and summary"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_RECAP_ID)}
  globals={DESKTOP}
  play={callPeopleAre(m.activity_call_people_joined(), ["Ada Lovelace", "Sam Lovelace", "Noor Lovelace"])}
/>

<Story
  name="Source: call, long agenda"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(CALL_AGENDA_ID)}
  globals={DESKTOP}
  play={async ({ canvasElement }: PlayContext) => {
    const pane = await paneOf(canvasElement, "call", "ready");

    await waitFor(
      () =>
        expect(pane.querySelector("[data-cta-call-note]")?.textContent).toContain(
          "Anything blocking Thursday",
        ),
      SETTLE,
    );
  }}
/>

<Story
  name="Source: call, nothing yet"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_BARE_ID)}
  globals={DESKTOP}
  play={sourceHidden("call")}
/>

<Story
  name="Source: call, scheduled in circle chat"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_CHAT_ID)}
  globals={DESKTOP}
  play={highlightedIs("call", m.activity_source_call_titled({ title: "Importer standup" }))}
/>

<Story
  name="Source: call, started from a DM"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(CALL_DM_ID)}
  globals={DESKTOP}
  play={highlightedIs("call", m.activity_source_call(), "calling you now")}
/>

<Story
  name="Source: call, invited guests only"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_INVITED_ID)}
  globals={DESKTOP}
  play={async (context: PlayContext) => {
    await callPeopleAre(m.activity_call_people_invited(), [
      "jo@bramble.dev",
      "rui@bramble.dev",
      "mae@bramble.dev",
    ])(context);

    const rows = [...context.canvasElement.querySelectorAll("[data-cta-person]")];

    expect(rows.map((row) => row.querySelector("[role=img]")?.getAttribute("aria-label") ?? null)).toEqual([
      m.activity_call_person_going(),
      m.activity_call_person_declined(),
      null,
    ]);
  }}
/>

<Story
  name="Open: circle"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CIRCLE_ADDED_ID)}
  globals={DESKTOP}
  play={opensAs("circle", m.activity_open_circle(), `/circles/${circleRow.slug}`)}
/>

<Story
  name="Open: call"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_LATER_ID)}
  globals={DESKTOP}
  play={opensAs("call", m.activity_open_call(), "call-later")}
/>

<Story
  name="Open: call recap"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(CALL_RECAP_ID)}
  globals={DESKTOP}
  play={opensAs("call", m.activity_open_recap(), "call-recap")}
/>

<Story
  name="Open: integration settings"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(INTEGRATION_LOST_ID)}
  globals={DESKTOP}
  play={opensAs("integration", m.activity_open_settings(), "/settings/workspace/integrations")}
/>

<Story
  name="Open: app"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={opensAs("appStream", m.activity_open_app(), "app-streams?stream=")}
/>

<Story
  name="Open: move request DM"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={DESKTOP}
  play={opensAs("moveRequest", m.activity_open_dm(), "/people/member-fabia")}
/>

<Story
  name="Open: promise message, phone"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(PROMISE_OPEN_ID)}
  globals={PHONE}
  play={opensAs("promise", m.activity_open_message(), "#message-dm-pricing-copy")}
/>

<Story
  name="Source: move request, the messages being moved"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_REQUEST_ID)}
  globals={DESKTOP}
  play={moveSourceIs("ready", {
    count: 3,
    text: "Let's take it to Backend so Theo sees it.",
    shows: "thread",
  })}
/>

<Story
  name="Source: move request, partly loaded falls back to the preview"
  args={{ state: "details", theme: "light" }}
  parameters={atItem(MOVE_PARTIAL_ID)}
  globals={DESKTOP}
  play={moveSourceIs("ready", {
    count: 2,
    text: "Happy to, if Theo agrees the pool is the problem.",
    shows: "preview",
  })}
/>

<Story
  name="Source: move request with no messages"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_EMPTY_ID)}
  globals={DESKTOP}
  play={moveSourceIs("unavailable", { count: null, text: m.activity_move_no_messages() })}
/>

<Story
  name="Source: move request, messages deleted"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(MOVE_DELETED_ID)}
  globals={DESKTOP}
  play={sourceIs("moveRequest", "unavailable", m.activity_source_unavailable())}
/>

<Story
  name="Source: app, the events that came in"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={appShowsItsEvents("log-launch-1")}
/>

<Story
  name="Source: app, row without a stream position"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_QUIET_ID)}
  globals={DESKTOP}
  play={appShowsItsEvents(null)}
/>

<Story
  name="Source: app, cited event deleted"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_EVENT_GONE_ID)}
  globals={DESKTOP}
  play={appShowsItsEvents(null)}
/>

<Story
  name="Source: app, no events yet"
  args={{ state: "details", theme: "dark" }}
  parameters={atItem(APP_STREAM_EMPTY_ID)}
  globals={DESKTOP}
  play={sourceIs("appStream", "unavailable", m.activity_app_stream_no_events())}
/>

<Story
  name="Source: app, event couldn't load"
  args={{ state: "details", theme: "dark", detailState: "sourceFailed" }}
  parameters={atItem(APP_STREAM_ID)}
  globals={DESKTOP}
  play={async (context: PlayContext) => {
    await sourceIs("appStream", "unavailable", m.activity_source_failed())(context);
    const pane = await paneOf(context.canvasElement, "appStream", "ready");

    expect(pane.querySelector("[data-cta-source-retry]")?.textContent).toContain(
      m.common_actions_try_again(),
    );
  }}
/>
