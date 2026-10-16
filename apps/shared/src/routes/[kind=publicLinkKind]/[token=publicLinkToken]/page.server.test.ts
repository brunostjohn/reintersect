import type { PageServerLoad } from "./$types";
import { rootSubdomainFor } from "@reintersect/effect/clientUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import { backendUrlFor } from "$lib/serviceOrigins";
import { config, load } from "./+page.server";

const env = vi.hoisted(() => ({
  static: {
    APP_DEPLOYMENT_ENV: "dev",
    CI: "",
    VERCEL: "",
    SHARED_ISR_BYPASS_TOKEN: "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9",
  },
  private: { APP_DEPLOYMENT_ENV: "dev" },
}));

vi.mock("$env/static/private", () => env.static);

vi.mock("$env/dynamic/private", () => ({ env: env.private }));

type LoadEvent = Parameters<PageServerLoad>[0];

const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

const SHARE_ORIGIN = rootSubdomainFor("shared", "dev");

const PUBLIC_LINK_URL = `${rootSubdomainFor("api", "dev")}/public-links/${TOKEN}`;

const OEMBED_URL = `${SHARE_ORIGIN}/oembed?${new URLSearchParams({
  url: `${SHARE_ORIGIN}/chat/${TOKEN}`,
  format: "json",
})}`;

const AT = "2026-10-07T09:00:00.000Z";

const AUTHOR = {
  id: "member_dana",
  name: "Dana Reyes",
  avatarUrl: null,
  kind: "member",
  workspaceName: null,
  peerKind: null,
};

const RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const CHAT_WIRE = {
  kind: "agentChat",
  link: { title: "Pricing page rewrite", snapshotAt: AT, includeReplies: false },
  workspace: { name: "Acme", logoUrl: null, seed: "org_acme" },
  circle: null,
  sharer: AUTHOR,
  payload: {
    agent: { name: "Claude Code", seed: "conversation_1", harness: "claudeCode" },
    owner: AUTHOR,
    turns: [
      {
        _tag: "assistant",
        id: "event_2",
        createdAt: AT,
        parts: [
          { _tag: "text", markdown: "## Plan" },
          { _tag: "step", title: "Ran a command", icon: "terminal", count: 2 },
        ],
      },
    ],
    resources: RESOURCES,
  },
};

const PAGE_LOCATION = {
  origin: "https://shared-git-preview.vercel.app",
  hostname: "shared-git-preview.vercel.app",
  port: "",
  protocol: "https:",
  get search(): string {
    throw new Error("The public link load must not read the query string");
  },
  get searchParams(): URLSearchParams {
    throw new Error("The public link load must not read the query string");
  },
};

const backendAnswers = (respond: () => Response | Promise<Response>) => {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input instanceof Request ? input.url : input) === PUBLIC_LINK_URL
          ? respond()
          : new Response(null, { status: 404 }),
      ),
    ),
  );
};

const loadLink = async (kind: "post" | "decision" | "chat" | "passport" = "chat") => {
  const setHeaders = vi.fn();
  const data = await load({
    params: { kind, token: TOKEN },
    url: PAGE_LOCATION,
    setHeaders,
  } as unknown as LoadEvent);
  if (data === undefined) throw new Error("the public link load returned no page data");

  return { data, setHeaders };
};

beforeEach(() => {
  backendAnswers(() => Response.json(CHAT_WIRE));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("public link ISR config", () => {
  it("caches one page per path like the recap, revalidated on demand", () => {
    expect(config).toEqual({
      isr: { expiration: 7200, bypassToken: env.static.SHARED_ISR_BYPASS_TOKEN, allowQuery: [] },
    });
  });
});

describe("public link server load", () => {
  it("hands the page the snapshot as plain JSON with its paths and oEmbed discovery", async () => {
    const { data, setHeaders } = await loadLink();

    expect(data).toEqual({
      state: { _tag: "Ready", link: CHAT_WIRE },
      shareOrigin: SHARE_ORIGIN,
      pagePath: `/chat/${TOKEN}`,
      embedPath: `/embed/chat/${TOKEN}`,
      oembedUrl: OEMBED_URL,
      backendUrl: backendUrlFor(PAGE_LOCATION),
    });
    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data);
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({
      "x-shared-append-link": `<${OEMBED_URL}>; rel="alternate"; type="application/json+oembed"`,
    });
  });

  it("drops anything the backend sends beyond the public contract", async () => {
    backendAnswers(() => Response.json({ ...CHAT_WIRE, media: [{ fileId: "file_1" }] }));

    const { data } = await loadLink();

    expect(data.state).toEqual({ _tag: "Ready", link: CHAT_WIRE });
  });

  it.each(["post", "decision"] as const)(
    "answers a real 404 when a chat's token is opened under /%s",
    async (kind) => {
      const { data, setHeaders } = await loadLink(kind);

      expect(data.state).toEqual({ _tag: "Missing" });
      expect(data.pagePath).toBe(`/${kind}/${TOKEN}`);
      expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ "x-shared-status": "404" });
    },
  );

  it("answers a real 404 for a stopped, rotated or unknown link", async () => {
    backendAnswers(() => Response.json({ _tag: "PublicLinkUnavailableError" }, { status: 404 }));

    const { data, setHeaders } = await loadLink();

    expect(data.state).toEqual({ _tag: "Missing" });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ "x-shared-status": "404" });
  });

  it.each([
    [429, "rateLimited"],
    [500, "upstream"],
    [503, "upstream"],
  ] as const)("answers 503 when the backend answers %i", async (status, reason) => {
    backendAnswers(() => new Response(null, { status }));

    const { data, setHeaders } = await loadLink();

    expect(data.state).toEqual({ _tag: "Unavailable", reason });
    expect(setHeaders).toHaveBeenCalledExactlyOnceWith({ "x-shared-status": "503" });
  });

  it("answers 503 when the backend can't be reached", async () => {
    backendAnswers(() => Promise.reject(new TypeError("fetch failed")));

    const { data } = await loadLink();

    expect(data.state).toEqual({ _tag: "Unavailable", reason: "unreachable" });
  });

  it("hands a passport over under its bearer's live identity, never the frozen one", async () => {
    const { passport } = PUBLIC_LINK_STORY_FIXTURES;
    const frozenName = passport.payload.passport.bearer.name;

    backendAnswers(() =>
      Response.json({ ...passport, sharer: { ...passport.sharer, name: "Ada Lovelace" } }),
    );

    const { data } = await loadLink("passport");
    if (data.state._tag !== "Ready" || data.state.link.kind !== "passport") {
      throw new Error("the passport load is not ready");
    }

    const { link, payload } = data.state.link;

    expect(link.title).toBe("Ada Lovelace");
    expect(payload.passport.bearer).toMatchObject({ name: "Ada Lovelace", firstName: "Ada" });
    expect(payload.passport.nodes[0]).toMatchObject({ band: "self", name: "Ada Lovelace" });
    expect(JSON.stringify(data)).not.toContain(frozenName);
  });

  it("treats a snapshot that breaks the contract as a bug, not a missing link", async () => {
    backendAnswers(() => Response.json({ ...CHAT_WIRE, kind: "call" }));

    await expect(loadLink()).rejects.toThrow();
  });
});
