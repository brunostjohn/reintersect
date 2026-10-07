import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import JoinInvalid from "./JoinInvalid.svelte";
import JoinLandingHost from "./JoinLandingHost.test.svelte";
import { joinInvalidCopy } from "./joinCopy";
import {
  STORY_DISCORD_INVITE,
  STORY_LONG_NAMES_INVITE,
  STORY_NO_INVITER_INVITE,
  STORY_NORTHWIND_INVITE,
  STORY_SLACK_ONLY_INVITE,
} from "./joinStoryFixtures";

const REINTERSECT_HREF = "https://app.reintersect.test/connect/join/invite_token-1/reintersect";

const noop = () => {};

const withoutComments = (html: string) => html.replaceAll(/<!--[\s\S]*?-->/gu, "");

const textOf = (html: string) =>
  withoutComments(html)
    .replaceAll(/<[^>]+>/gu, "")
    .replaceAll(/\s+/gu, " ")
    .trim();

const renderLanding = (props: Partial<ComponentProps<typeof JoinLandingHost>> = {}) =>
  withoutComments(
    render(JoinLandingHost, {
      props: {
        invite: STORY_NORTHWIND_INVITE,
        reintersectHref: REINTERSECT_HREF,
        onadd: noop,
        onretry: noop,
        ...props,
      },
    }).body,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("JoinPage on the server", () => {
  it("puts the whole invite sentence, both columns and both paths in the HTML", () => {
    const body = renderLanding();
    const text = textOf(body);

    expect(text).toContain("Mara");
    expect(text).toContain("Quinn from");
    expect(text).toContain(
      "Northwind invited you to connect with their 🚀 Launch partners circle.",
    );
    expect(body).toContain(m.connect_join_intro());
    expect(body).toContain(m.connect_join_slack_column_title());
    expect(body).toContain(m.connect_join_slack_one_reply());
    expect(body).toContain(m.connect_join_reintersect_column_title());
    expect(body).toContain(
      m.connect_join_reintersect_conversations({ circle: "🚀 Launch partners" }),
    );
    expect(body).toContain(m.connect_join_add_to_slack());
    expect(body).toContain(m.connect_join_footer());
  });

  it("links the Reintersect path to the dashboard, so it works before any script runs", () => {
    const body = renderLanding();

    expect(body).toMatch(
      new RegExp(
        `<a[^>]*href="${REINTERSECT_HREF}"[^>]*data-testid="connect-join-use-reintersect"`,
      ),
    );
  });

  it("draws the workspace as a rounded-square logo tile", () => {
    expect(renderLanding()).toContain("rounded-[20%]");
  });

  it("names only the workspace when nobody sent the invite", () => {
    const body = renderLanding({ invite: STORY_NO_INVITER_INVITE });

    expect(textOf(body)).toContain("invited you to connect with their 🧭 Rocicorp circle.");
    expect(body).not.toContain("Bruno");
  });

  it("names a circle without an emoji by its name alone", () => {
    const text = textOf(renderLanding({ invite: STORY_LONG_NAMES_INVITE }));

    expect(text).toContain("with their Launch partners and incident follow-ups circle.");
  });

  it("offers only Slack when the invite has no Reintersect path", () => {
    const body = renderLanding({ invite: STORY_SLACK_ONLY_INVITE });

    expect(body).toContain(m.connect_join_intro_slack_only());
    expect(body).toContain(m.connect_join_add_to_slack());
    expect(body).not.toContain("connect-join-use-reintersect");
  });

  it("puts the Discord column, the Discord path and the 2FA note in the HTML when offered", () => {
    const body = renderLanding({ invite: STORY_DISCORD_INVITE });

    expect(body).toContain(m.connect_join_intro_chat());
    expect(body).toContain(m.connect_join_slack_column_title());
    expect(body).toContain(m.connect_discord_join_column_title());
    expect(body).toContain(m.connect_discord_join_posts_replies());
    expect(body).toContain('data-testid="connect-join-add-to-discord"');
    expect(body).toContain(m.connect_discord_join_two_factor());
  });

  it("leaves Discord out of an invite that doesn't offer it", () => {
    const body = renderLanding();

    expect(body).not.toContain(m.connect_discord_join_column_title());
    expect(body).not.toContain("connect-join-add-to-discord");
    expect(body).not.toContain(m.connect_discord_join_two_factor());
  });

  it("shows the Slack outcome line above the columns", () => {
    const body = renderLanding({ notice: m.connect_join_slack_denied() });

    expect(body).toMatch(/role="status"[^>]*>[^<]*Slack didn/u);
  });

  it("renders the failed state with a retry and no invite", () => {
    const body = renderLanding({ invite: undefined, loadFailed: true });

    expect(body).toContain(m.connect_join_load_failed());
    expect(body).toContain(m.common_actions_try_again());
    expect(body).not.toContain("connect-join-page");
  });
});

describe("JoinInvalid on the server", () => {
  it("nests the inline faces where the browser keeps them, so hydration never repairs the HTML", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});

    render(JoinInvalid, {
      props: joinInvalidCopy({ reason: "consumed", parties: STORY_NORTHWIND_INVITE }),
    });

    expect(
      report.mock.calls.filter(([message]) => String(message).includes("invalid_placement")),
    ).toStrictEqual([]);
  });

  it("names the inviter and the workspace on a closed invite", () => {
    const html = withoutComments(
      render(JoinInvalid, {
        props: joinInvalidCopy({ reason: "expired", parties: STORY_NORTHWIND_INVITE }),
      }).body,
    );

    expect(html).toContain(m.connect_join_invalid_expired_title());
    expect(textOf(html)).toContain("Quinn from");
    expect(textOf(html)).toContain("for a new one.");
    expect(html).toContain('data-testid="connect-join-invalid"');
  });
});
