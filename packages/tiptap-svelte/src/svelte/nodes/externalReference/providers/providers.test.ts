// @vitest-environment jsdom

import type {
  GithubFileReferenceDetails,
  GithubIssueReferenceDetails,
  GranolaReferenceDetails,
  LinearCycleDetails,
} from "@reintersect/effect/schema";
import { connectorResourceStateOf, EXTERNAL_REFERENCE_PROVIDERS } from "@reintersect/effect/schema";
import { describe, expect, it, vi } from "vitest";
import {
  connectorRecordOf,
  LINEAR_CYCLE_DETAILS as cycle,
  LINEAR_PROJECT_DETAILS as project,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import { referencePresentation } from "#svelte/nodes/externalReference/presentation.ts";
import { referenceProviders, referenceSearchFor, referenceSlashCommands } from "./index";

vi.mock("@reintersect/ui", () => ({
  COMPACT_MENU_CONTENT_CLASS: "compact-menu",
  cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
  syncShimmerPhase: () => undefined,
  useIsPhone: () => ({ current: false }),
  useTimestamp: () => ({ time: "2h ago" }),
}));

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
  it("registers exactly the providers the reference schema knows", () => {
    expect(Object.keys(referenceProviders).sort()).toEqual(
      EXTERNAL_REFERENCE_PROVIDERS.map(({ name }) => name).sort(),
    );
  });

  it.each(Object.keys(referenceProviders))("gives %s every registry field", (name) => {
    const provider = referenceProviders[name as keyof typeof referenceProviders];

    expect(provider.label).toBeTruthy();
    expect(Object.values(provider.settingsCopy).every(Boolean)).toBe(true);
    expect(provider.settingsCopy.connectAction).toContain(provider.label);
    expect(provider.settingsCopy.rateLimited).toContain(provider.label);
    expect(provider.cardCopy.objectName).toBeTruthy();
  });

  it("collects one slash command per searchable provider", () => {
    expect(referenceSlashCommands.map(({ provider }) => provider).sort()).toEqual([
      "github",
      "granola",
      "linear",
    ]);
    expect(referenceSearchFor("granola weekly")).toMatchObject({ query: "weekly" });
    expect(referenceSearchFor("linear REI-1")).toMatchObject({ query: "REI-1" });
    expect(referenceSearchFor("github issues login")).toMatchObject({ query: "issues login" });
    expect(referenceSearchFor("granola")).toMatchObject({ query: "" });
    expect(referenceSearchFor("table")).toBeUndefined();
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
