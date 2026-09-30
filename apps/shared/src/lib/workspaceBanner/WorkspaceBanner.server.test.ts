import type { ViewerSurface } from "./viewerCallWire";
import { QueryClient } from "@tanstack/svelte-query";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { memberPillDismissalKey } from "./memberPillDismissal";
import { viewerCallQueryKey, viewerCallQueryOptions } from "./viewerCallQuery";
import WorkspaceBannerHost from "./WorkspaceBannerHost.test.svelte";

const page = vi.hoisted(() => ({
  url: new URL(
    "https://shared.reintersect.com/call/rcp4k2m9x7sharedrcp4k2m9x7sharedrcp4k2m9x7s?segment=12",
  ),
}));

vi.mock("$app/state", () => ({ page }));

const TOKEN = "rcp4k2m9x7sharedrcp4k2m9x7sharedrcp4k2m9x7s";

const RECAP_URL =
  "https://app.reintersect.com/circles/launch/conversation/post-1/call/call-1/summary?source=share";

const CALL_URL = "https://app.reintersect.com/circles/launch/conversation/post-1?call=call-1";

const MEMBER = {
  member: true,
  url: RECAP_URL,
  circle: { name: "Launch crew", emoji: "🚀" },
  workspace: null,
} as const;

const serverClient = () => new QueryClient({ defaultOptions: { queries: { enabled: false } } });

interface BannerHtmlOptions {
  readonly client: QueryClient;
  readonly surface?: ViewerSurface;
}

const bannerHtml = ({ client, surface = "recap" }: BannerHtmlOptions) =>
  render(WorkspaceBannerHost, { props: { client, surface, token: TOKEN } }).body;

const answered = (answer: unknown, surface: ViewerSurface = "recap") => {
  const client = serverClient();

  client.setQueryData(viewerCallQueryKey({ surface, token: TOKEN }), answer);

  return client;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workspace banner", () => {
  it("renders nothing while the check hasn't answered, so the cached page never changes", () => {
    expect(bannerHtml({ client: serverClient() })).not.toContain("<a");
  });

  it("offers a member the in-app recap at the segment the page is showing", () => {
    const html = bannerHtml({ client: answered(MEMBER) });

    expect(html).toContain(`href="${RECAP_URL}&amp;segment=12"`);
    expect(html).toContain("Launch crew");
    expect(html).toMatch(/aria-hidden="true">🚀<\/span>/u);
    expect(html).toContain("You're in this circle");
    expect(html).toContain("Open in Reintersect");
    expect(html).toContain('aria-label="Hide for now"');
    expect(html).not.toContain(">In ");
    expect(html).not.toContain("target=");
  });

  it("names the workspace when opening the recap switches to it, with the short action", () => {
    const switchUrl =
      "https://app.reintersect.com/open/org-2/circles/launch/conversation/post-1/call/call-1/summary?source=share";
    const html = bannerHtml({
      client: answered({ ...MEMBER, url: switchUrl, workspace: { name: "Northwind" } }),
    });

    expect(html).toContain("In Northwind");
    expect(html).toContain(`href="${switchUrl}&amp;segment=12"`);
    expect(html).not.toContain("Open in Reintersect");
  });

  it("offers a member on an invite the call's card, without the page's query", () => {
    const html = bannerHtml({
      client: answered({ ...MEMBER, url: CALL_URL }, "rsvp"),
      surface: "rsvp",
    });

    expect(html).toContain(`href="${CALL_URL}"`);
    expect(html).toContain("You're in this circle");
    expect(html).toContain("Answer in Reintersect");
  });

  it("stays hidden for a link the member dismissed earlier in this browser session", () => {
    const dismissals = new Map([[memberPillDismissalKey({ surface: "recap", token: TOKEN }), "1"]]);

    vi.stubGlobal("sessionStorage", { getItem: (key: string) => dismissals.get(key) ?? null });

    expect(bannerHtml({ client: answered(MEMBER) })).not.toContain("<a");
  });

  it("leaves out an empty circle emoji", () => {
    const html = bannerHtml({
      client: answered({ ...MEMBER, circle: { ...MEMBER.circle, emoji: " " } }),
    });

    expect(html).toContain("Launch crew");
    expect(html).not.toContain("text-sm leading-none");
  });

  it("renders nothing for a guest or someone outside the circle", () => {
    expect(bannerHtml({ client: answered({ member: false }) })).not.toContain("<a");
  });

  it("renders nothing, and shows no error, when the check fails", async () => {
    const client = serverClient();
    const failing = vi.fn<typeof fetch>(
      Object.assign(() => Promise.resolve(new Response(null, { status: 500 })), {
        preconnect: globalThis.fetch.preconnect,
      }),
    );

    await client.prefetchQuery(
      viewerCallQueryOptions({
        origin: page.url.origin,
        surface: "recap",
        token: TOKEN,
        fetch: failing,
      }),
    );

    expect(
      client.getQueryState(viewerCallQueryKey({ surface: "recap", token: TOKEN }))?.status,
    ).toBe("error");
    expect(bannerHtml({ client })).not.toContain("<a");
    expect(failing).toHaveBeenCalledOnce();
  });
});
