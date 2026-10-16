// @vitest-environment jsdom

import type {
  GithubFileReferenceDetails,
  GithubIssueReferenceDetails,
  GranolaReferenceDetails,
  LinearCycleDetails,
  ReintersectReferenceDetails,
  WebReferenceDetails,
} from "@reintersect/effect/schema";
import { connectorResourceStateOf, EXTERNAL_REFERENCE_PROVIDERS } from "@reintersect/effect/schema";
import { describe, expect, it, vi } from "vitest";
import {
  connectorRecordOf,
  LINEAR_CYCLE_DETAILS as cycle,
  LINEAR_PROJECT_DETAILS as project,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import { referencePresentation } from "#svelte/nodes/externalReference/presentation.ts";
import { referenceProviders } from "./index";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    COMPACT_MENU_CONTENT_CLASS: "compact-menu",
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    syncShimmerPhase: () => undefined,
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "2h ago" }),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});

const issue: typeof GithubIssueReferenceDetails.Type = {
  provider: "github",
  kind: "issue",
  owner: "acme",
  repo: "app",
  identifier: "acme/app#12",
  url: "https://github.com/acme/app/issues/12",
  title: "Composer loses the draft",
  description: null,
  number: 12,
  state: "closed",
  stateReason: "not_planned",
  author: "octocat",
  createdAt: null,
  updatedAt: null,
  closedAt: null,
  commentCount: null,
};

const file: typeof GithubFileReferenceDetails.Type = {
  provider: "github",
  kind: "file",
  owner: "acme",
  repo: "app",
  identifier: "acme/app:src/lib/editor/Editor.svelte",
  url: "https://github.com/acme/app/blob/dev/src/lib/editor/Editor.svelte",
  title: "Editor.svelte",
  description: null,
  path: "src/lib/editor/Editor.svelte",
  ref: "dev",
  sha: null,
  size: null,
  language: "Svelte",
  htmlUrl: null,
};

const note: GranolaReferenceDetails = {
  provider: "granola",
  identifier: "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
  url: "https://notes.granola.ai/d/3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
  title: "Weekly sync",
  description: "Shipped the composer fix.",
  folderNames: ["Product"],
  startedAt: "2026-09-18T09:00:00.000Z",
  durationMinutes: 45,
  transcriptAvailable: true,
};

describe("reference provider registry", () => {
  it("registers the connector providers plus web, Reintersect and integrations", () => {
    expect(Object.keys(referenceProviders).sort()).toEqual(
      [
        ...EXTERNAL_REFERENCE_PROVIDERS.map(({ name }) => name),
        "web",
        "reintersect",
        "integration",
      ].sort(),
    );
  });

  it.each(Object.keys(referenceProviders))("gives %s every registry field", (name) => {
    const provider = referenceProviders[name as keyof typeof referenceProviders];
    const copy = provider.cardCopy({
      provider: name as keyof typeof referenceProviders,
      identifier: "post:post_1",
      url: "https://example.com/",
      title: null,
    });

    expect(provider.label).toBeTruthy();
    expect(Object.values(provider.settingsCopy).every(Boolean)).toBe(true);
    expect(provider.settingsCopy.connectAction).toContain(provider.label);
    expect(provider.settingsCopy.rateLimited).toContain(provider.label);
    expect(copy.objectName).toBeTruthy();
    expect(copy.inaccessible).not.toMatch(/[\u2013\u2014]/u);
  });
});

describe("reference presentation", () => {
  it("names a GitHub target by its kind", () => {
    expect(
      referencePresentation({
        provider: "github",
        identifier: "acme/app#12",
        url: "https://github.com/acme/app/pull/12",
        title: null,
      }),
    ).toEqual({ providerName: "GitHub", typeLabel: "pull request" });
  });

  it("names an integration reference by its kind", () => {
    expect(
      referencePresentation({
        provider: "integration",
        identifier: "cm8x2k1v40000abcd1234efgh:pull-request:pr_12",
        url: "https://code.example.com/acme/web/pull/12",
        title: null,
      }),
    ).toEqual({ providerName: "App", typeLabel: "pull request" });
  });

  it("names a Granola note", () => {
    expect(
      referencePresentation({
        provider: "granola",
        identifier: note.identifier,
        url: note.url,
        title: null,
      }),
    ).toEqual({ providerName: "Granola", typeLabel: "note" });
  });

  it("labels a Linear project by name and identifies it by id", () => {
    expect(referenceProviders.linear.detailLabel(project)).toBe("Mobile reliability");
    expect(referenceProviders.linear.detailIdentity(project)).toEqual({
      identifier: "9f2a1c",
      url: project.url,
      title: "Mobile reliability",
    });
  });

  it("names a Linear cycle by its team key and number, not by the id Linear returns", () => {
    const resolved: LinearCycleDetails = { ...cycle, id: "a9f0c3d2-6b1e-4d77-8c22-1f5a7e0b9d34" };

    expect(referenceProviders.linear.detailLabel(resolved)).toBe("REI cycle 12");
    expect(referenceProviders.linear.detailIdentity(resolved)).toEqual({
      identifier: "REI-12",
      url: cycle.url,
      title: "REI cycle 12",
    });
  });

  it("falls back to the cycle number when the cycle carries no reference url", () => {
    const unaddressed: LinearCycleDetails = { ...cycle, name: null, url: null };

    expect(referenceProviders.linear.detailLabel(unaddressed)).toBe("Cycle 12");
    expect(referenceProviders.linear.detailIdentity(unaddressed)).toEqual({
      identifier: cycle.id,
      url: "",
      title: "Cycle 12",
    });
  });

  it("labels a GitHub issue by title and a file by its name, identified by its path", () => {
    expect(referenceProviders.github.detailLabel(issue)).toBe("Composer loses the draft");
    expect(referenceProviders.github.detailIdentity(issue)).toEqual({
      identifier: "acme/app#12",
      url: issue.url,
      title: "Composer loses the draft",
    });
    expect(referenceProviders.github.detailLabel(file)).toBe("Editor.svelte");
    expect(referenceProviders.github.detailIdentity(file)).toEqual({
      identifier: "acme/app:src/lib/editor/Editor.svelte",
      url: file.url,
      title: "src/lib/editor/Editor.svelte",
    });
  });

  it("labels a Granola note by title", () => {
    expect(referenceProviders.granola.detailLabel(note)).toBe("Weekly sync");
    expect(referenceProviders.granola.detailIdentity(note)).toEqual({
      identifier: note.identifier,
      url: note.url,
      title: "Weekly sync",
    });
  });
});

describe("reference chips", () => {
  const attrsOf = (url: string, title: string | null) => ({
    provider: "linear" as const,
    identifier: "9f2a1c",
    url,
    title,
  });

  it("puts the connector state on a project chip", () => {
    const state = connectorResourceStateOf(connectorRecordOf(project));

    expect(
      referenceProviders.linear.chip({
        attrs: attrsOf(project.url, "Mobile reliability"),
        details: project,
        state,
      }),
    ).toEqual({ text: "Mobile reliability", pill: state.label });
    expect(state.label).toBeTruthy();
  });

  it("puts the connector state on a cycle chip", () => {
    const state = connectorResourceStateOf(connectorRecordOf(cycle));

    expect(
      referenceProviders.linear.chip({
        attrs: attrsOf(cycle.url ?? "", "Cycle 12"),
        details: cycle,
        state,
      }),
    ).toEqual({ text: "Cycle 12", pill: state.label });
  });

  it("reads an untitled cycle chip as a cycle, never as an issue identifier", () => {
    expect(
      referenceProviders.linear.chip({
        attrs: {
          provider: "linear",
          identifier: "CUS-1",
          url: "https://linear.app/acme/team/CUS/cycle/1",
          title: null,
        },
        details: undefined,
        state: undefined,
      }),
    ).toEqual({ text: "CUS cycle 1", pill: undefined });
    expect(
      referenceProviders.linear.chip({
        attrs: {
          provider: "linear",
          identifier: "CUS-1",
          url: "https://linear.app/acme/issue/CUS-1",
          title: null,
        },
        details: undefined,
        state: undefined,
      }),
    ).toEqual({ text: "CUS-1", pill: undefined });
  });

  it("reads an untitled GitHub file chip as its file name and keeps the issue identifier", () => {
    expect(
      referenceProviders.github.chip({
        attrs: { provider: "github", identifier: file.identifier, url: file.url, title: null },
        details: undefined,
        state: undefined,
      }),
    ).toEqual({ text: "Editor.svelte", pill: undefined });
    expect(
      referenceProviders.github.chip({
        attrs: { provider: "github", identifier: issue.identifier, url: issue.url, title: null },
        details: undefined,
        state: { tone: "muted", label: "Not planned", terminal: true },
      }),
    ).toEqual({ text: "acme/app#12", pill: undefined });
  });

  it("leaves an issue chip and a note chip without a pill", () => {
    expect(
      referenceProviders.linear.chip({
        attrs: {
          provider: "linear",
          identifier: "REI-123",
          url: "https://linear.app/acme/issue/REI-123",
          title: "Fix retries",
        },
        details: undefined,
        state: { tone: "info", label: "In progress", terminal: false },
      }),
    ).toEqual({ text: "Fix retries", pill: undefined });
    expect(
      referenceProviders.granola.chip({
        attrs: { provider: "granola", identifier: note.identifier, url: note.url, title: null },
        details: note,
        state: { tone: "neutral", label: "Notes", terminal: false },
      }),
    ).toEqual({ text: "Granola note", pill: undefined });
  });
});

describe("Linear card copy", () => {
  it.each([
    ["https://linear.app/acme/project/mobile-reliability-9f2a1c", "Project", "project"],
    ["https://linear.app/acme/team/REI/cycle/12", "Cycle", "cycle"],
    ["https://linear.app/acme/issue/REI-12", "Issue", "issue"],
  ])("names %s as a %s", (url, objectName, noun) => {
    expect(
      referenceProviders.linear.cardCopy({
        provider: "linear",
        identifier: "REI-12",
        url,
        title: null,
      }),
    ).toEqual({
      objectName,
      inaccessible: `This ${noun} isn’t available through this workspace’s Linear connection.`,
      removed: `This ${noun} is no longer available in Linear.`,
      removedSettings: false,
    });
  });
});

describe("web references", () => {
  const page: WebReferenceDetails = {
    provider: "web",
    kind: "page",
    identifier: "https://example.com/blog/launch",
    url: "https://example.com/blog/launch",
    title: "We launched",
    description: null,
    webPageId: "page_1",
    host: "example.com",
    siteName: "Example",
    ogType: null,
    publishedAt: null,
    author: null,
    lang: null,
    contentType: null,
    canonicalUrl: null,
    finalUrl: null,
    image: null,
    favicon: null,
    crawlStatus: "ready",
    failure: null,
    fetchedAt: null,
  };
  const attrs = {
    provider: "web" as const,
    identifier: page.identifier,
    url: page.url,
    title: null,
  };

  it("labels a page by its title and falls back to the address", () => {
    expect(referenceProviders.web.typeLabel(attrs)).toBe("Link");
    expect(referenceProviders.web.detailLabel(page)).toBe("We launched");
    expect(referenceProviders.web.detailLabel({ ...page, title: " " })).toBe(
      "example.com/blog/launch",
    );
    expect(referenceProviders.web.detailIdentity(page)).toEqual({
      identifier: page.identifier,
      url: page.url,
      title: "We launched",
    });
  });

  it("titles a chip from the page, then the node, then the address", () => {
    const chip = (title: string | null, details: WebReferenceDetails | undefined) =>
      referenceProviders.web.chip({ attrs: { ...attrs, title }, details, state: undefined });

    expect(chip("Seed title", page)).toEqual({ text: "We launched", pill: undefined });
    expect(chip("Seed title", undefined)).toEqual({ text: "Seed title", pill: undefined });
    expect(chip(null, undefined)).toEqual({ text: "example.com/blog/launch", pill: undefined });
  });

  it("words a missing page without a connection", () => {
    expect(referenceProviders.web.cardCopy(attrs)).toMatchObject({
      removedSettings: false,
    });
  });
});

describe("Reintersect references", () => {
  const CONVERSATION = "https://app.reintersect.com/circles/eng/conversation/post_1";
  const restricted = (
    kind: "post" | "decision" | "agent",
    identifier: string,
    url: string,
  ): ReintersectReferenceDetails => ({
    provider: "reintersect",
    kind,
    access: "restricted",
    identifier,
    url,
    title: "Conversation",
    description: null,
  });
  const attrsOf = (identifier: string, title: string | null = null) => ({
    provider: "reintersect" as const,
    identifier,
    url: CONVERSATION,
    title,
  });

  it.each([
    ["post:post_1", "Conversation"],
    ["decision:dec_1", "Decision"],
    ["agent:conv_1", "Agent chat"],
  ])("types %s as %s", (identifier, label) => {
    expect(referenceProviders.reintersect.typeLabel(attrsOf(identifier))).toBe(label);
    expect(
      referenceProviders.reintersect.chip({
        attrs: attrsOf(identifier),
        details: undefined,
        state: undefined,
      }),
    ).toEqual({ text: label, pill: undefined });
    expect(referenceProviders.reintersect.cardCopy(attrsOf(identifier)).objectName).toBe(label);
  });

  it("keeps the node title on the chip", () => {
    expect(
      referenceProviders.reintersect.chip({
        attrs: attrsOf("post:post_1", "Launch plan"),
        details: undefined,
        state: undefined,
      }),
    ).toEqual({ text: "Launch plan", pill: undefined });
  });

  it("identifies each kind by its prefixed id and permalink", () => {
    expect(
      referenceProviders.reintersect.detailIdentity(restricted("post", "post_1", CONVERSATION)),
    ).toEqual({ identifier: "post:post_1", url: CONVERSATION, title: "Conversation" });
    expect(
      referenceProviders.reintersect.detailIdentity(
        restricted("decision", "dec_1", `${CONVERSATION}#decision-dec_1`),
      ),
    ).toMatchObject({ identifier: "decision:dec_1", url: `${CONVERSATION}#decision-dec_1` });
    expect(
      referenceProviders.reintersect.detailIdentity(
        restricted("agent", "conv_1", "https://app.reintersect.com/agents/conv_1"),
      ),
    ).toMatchObject({ identifier: "agent:conv_1", title: "Agent chat" });
  });

  it("shows a title only when the viewer has full access", () => {
    const full: ReintersectReferenceDetails = {
      provider: "reintersect",
      kind: "agent",
      access: "full",
      identifier: "conv_1",
      url: "https://app.reintersect.com/agents/conv_1",
      title: "Pricing research",
      description: null,
      summary: null,
      lastActivityAt: null,
      ownerMemberId: "member_1",
      messageCount: 4,
    };

    expect(referenceProviders.reintersect.detailLabel(full)).toBe("Pricing research");
    expect(
      referenceProviders.reintersect.detailLabel({
        ...restricted("agent", "conv_1", full.url),
        title: "Secret",
      }),
    ).toBe("Agent chat");
  });
});
