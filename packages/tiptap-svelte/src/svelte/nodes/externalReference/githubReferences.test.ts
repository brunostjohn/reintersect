// @vitest-environment jsdom

import type { GithubReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectorRecordOf } from "./connectorRecordFixtures";
import GithubActionJobs from "./GithubActionJobs.svelte";
import GithubReferenceMeta from "./GithubReferenceMeta.svelte";
import {
  GITHUB_STORY_FILE,
  GITHUB_STORY_ISSUE,
  GITHUB_STORY_JOB,
  GITHUB_STORY_PR,
  GITHUB_STORY_REPOSITORY,
  GITHUB_STORY_RUN,
  GITHUB_STORY_WORKFLOW,
} from "./GithubStoryFixtures";
import Harness from "./Harness.test.svelte";

const device = vi.hoisted(() => ({ phone: false }));

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => device.phone);
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const mounted: Array<ReturnType<typeof mount>> = [];

const setVisibility = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  device.phone = false;
  setVisibility("visible");
  vi.restoreAllMocks();
  vi.useRealTimers();
});

let workspaces = 0;

const nextWorkspace = () => {
  workspaces += 1;

  return `github-workspace-${workspaces}`;
};

const createAdapter = () => {
  const resolve = vi.fn<ExternalReferenceAdapter["resolve"]>(async () => GITHUB_STORY_RUN);
  const requestRefresh = vi.fn<NonNullable<ExternalReferenceAdapter["requestRefresh"]>>(
    async () => undefined,
  );
  const adapter: ExternalReferenceAdapter = {
    resolve,
    requestRefresh,
    settingsHref: () => "/settings/workspace/integrations",
    accountSettingsHref: () => "/settings/agents/connectors",
    scopeKey: () => "workspace-1",
  };

  return { adapter, requestRefresh, resolve };
};

interface MountOptions {
  details: GithubReferenceDetails;
  adapter: ExternalReferenceAdapter;
  interactive?: boolean;
  synced?: boolean;
}

const mountReference = ({ adapter, details, interactive = true, synced = true }: MountOptions) => {
  const component = mount(Harness, {
    target: document.body,
    props: {
      adapter,
      orgId: nextWorkspace(),
      row: synced ? connectorRecordOf(details) : undefined,
      interactive,
      provider: "github" as const,
      identifier: details.identifier,
      url: details.url,
      title: details.title,
    },
  });
  mounted.push(component);
  flushSync();

  return component;
};

const openPreview = () => {
  document.querySelector("a")?.dispatchEvent(new FocusEvent("focus"));
  flushSync();
};

const closePreview = async () => {
  document.querySelector("a")?.dispatchEvent(new FocusEvent("blur"));
  flushSync();
  await vi.waitFor(() =>
    expect(document.querySelector("a")?.getAttribute("aria-expanded")).toBe("false"),
  );
};

const RUNNING_RUN = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null } as const;

describe("GitHub references", () => {
  it.each([
    { running: 1, failing: 0, label: "1 check pending" },
    { running: 2, failing: 0, label: "2 checks pending" },
    { running: 0, failing: 1, label: "1 failing" },
  ])("opens all PR checks when $label, even with an Actions run", ({ running, failing, label }) => {
    mounted.push(
      mount(GithubReferenceMeta, {
        target: document.body,
        props: {
          details: {
            ...GITHUB_STORY_PR,
            checks: { ...GITHUB_STORY_PR.checks, running, failing },
          },
        },
      }),
    );
    flushSync();

    const link = document.querySelector('a[aria-label$="View pull request checks"]');
    expect(link?.getAttribute("href")).toBe(`${GITHUB_STORY_PR.url}/checks`);
    expect(link?.textContent?.replace(/\s+/g, " ").trim()).toBe(label);
  });

  it("prioritizes active, errored, successful, pending, then skipped jobs without reordering ties", () => {
    const states = [
      ["Skipped", "completed", "skipped"],
      ["Pending", "queued", null],
      ["Success", "completed", "success"],
      ["Failure", "completed", "failure"],
      ["Running", "in_progress", null],
      ["Cancelled", "completed", "cancelled"],
      ["Waiting", "waiting", null],
      ["Neutral", "completed", "neutral"],
      ["Timed out", "completed", "timed_out"],
      ["Running second", "in_progress", null],
    ] as const;
    const jobs = states.map(([name, status, conclusion], index) => ({
      jobId: index + 1,
      name,
      status,
      conclusion,
      startedAt: null,
      completedAt: null,
      durationMs: null,
      failedStep: null,
    }));
    mounted.push(
      mount(GithubActionJobs, {
        target: document.body,
        props: { details: { ...GITHUB_STORY_RUN, jobs, totalJobs: jobs.length } },
      }),
    );
    flushSync();

    expect(
      Array.from(document.querySelectorAll("a [title]")).map((node) => node.getAttribute("title")),
    ).toEqual(states.map(([name]) => name));
    expect(document.querySelectorAll("[data-running]")).toHaveLength(
      states.filter(([, status]) => status === "in_progress").length,
    );
  });

  it.each([
    GITHUB_STORY_REPOSITORY,
    GITHUB_STORY_PR,
    GITHUB_STORY_ISSUE,
    GITHUB_STORY_FILE,
    GITHUB_STORY_WORKFLOW,
    GITHUB_STORY_RUN,
    GITHUB_STORY_JOB,
  ])(
    "renders a synchronised $kind record and preserves its GitHub destination",
    async (details) => {
      const { adapter, resolve } = createAdapter();
      mountReference({ adapter, details });
      openPreview();

      await vi.waitFor(() =>
        expect(
          document.querySelector(`a[aria-label="Open ${details.title} in GitHub"]`),
        ).not.toBeNull(),
      );
      expect(resolve).not.toHaveBeenCalled();
      const link = Array.from(document.querySelectorAll("a")).find(
        (element) => element.getAttribute("aria-label") === `Open ${details.title} in GitHub`,
      );
      expect(link?.href).toBe(details.url);
      expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
      expect(document.body.textContent).not.toContain("Linear");
      expect(document.body.textContent).not.toContain("Open in GitHub");
      await vi.waitFor(() => {
        if (details.kind === "pull_request") {
          expect(
            document
              .querySelector('a[aria-label$="View latest workflow run for these checks"]')
              ?.getAttribute("href"),
          ).toBe(details.checks?.runUrl);
        }
        if (details.kind === "job") {
          expect(document.body.textContent).toContain("Failed 2h ago");
          const runLink = Array.from(document.querySelectorAll("a")).find((element) =>
            element.textContent?.replace(/\s+/g, " ").includes("CI #6153"),
          );
          expect(runLink?.href).toBe(
            `https://github.com/${details.owner}/${details.repo}/actions/runs/${details.runId}`,
          );
        }
        if (details.kind === "repository") {
          expect(document.querySelector('[aria-label="Private repository"]')).not.toBeNull();
        }
      });
    },
  );

  it("paints a pull request with its author, labels and review decision", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: GITHUB_STORY_PR });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Open"));
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("changes requested");
    expect(text).toContain("octocat");
    expect(text).toContain("into dev");
    expect(text).toContain("+312");
    expect(
      document.querySelector("[data-facehash-name]")?.getAttribute("data-facehash-image"),
    ).toBe(GITHUB_STORY_PR.authorAvatarUrl);
    const dots = Array.from(document.querySelectorAll("span.size-2.rounded-full"));
    expect(dots.map((dot) => dot.parentElement?.getAttribute("title"))).toEqual(
      GITHUB_STORY_PR.labels.map((label) => label.name),
    );
    expect(dots.map((dot) => dot.getAttribute("style"))).toEqual([
      "background-color: rgb(29, 118, 219);",
      "background-color: rgb(14, 138, 22);",
      "background-color: currentcolor;",
    ]);
  });

  it("keeps the review word off a merged pull request", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: { ...GITHUB_STORY_PR, state: "merged" } });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Merged"));
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).not.toContain("changes requested");
    expect(text).toContain("octocat");
  });

  it("seeds a facehash from the login and drops the label row when a pull request has neither", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: { ...GITHUB_STORY_PR, authorAvatarUrl: null, labels: [] } });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Open"));
    const avatar = document.querySelector("[data-facehash-name]");
    expect(avatar?.getAttribute("data-facehash-seed")).toBe("octocat");
    expect(avatar?.getAttribute("data-facehash-name")).toBe("octocat");
    expect(avatar?.getAttribute("data-facehash-image")).toBe("");
    expect(document.querySelectorAll("span.size-2.rounded-full")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("needs review");
  });

  it("paints an issue with its people, labels and comment count", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: GITHUB_STORY_ISSUE });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Open"));
    const text = document.body.textContent ?? "";
    expect(text).toContain("Reintersect/Reintersect");
    expect(text).toContain("#1791");
    expect(text).toContain("Updated 2h ago");
    expect(text).toContain("octocat, hubot");
    expect(text).toContain("Mobile reliability");
    expect(text).toContain("7");
    expect(
      Array.from(document.querySelectorAll("[title]")).map((node) => node.getAttribute("title")),
    ).toEqual(expect.arrayContaining(["bug", "composer", "needs repro"]));
    expect(
      document.querySelector("[data-facehash-name]")?.getAttribute("data-facehash-image"),
    ).toBe(GITHUB_STORY_ISSUE.authorAvatarUrl);
    expect(document.querySelector("svg.lucide-circle-dot")).not.toBeNull();
  });

  it("names why a closed issue is closed and dates it from the close", async () => {
    const { adapter } = createAdapter();
    mountReference({
      adapter,
      details: {
        ...GITHUB_STORY_ISSUE,
        state: "closed",
        stateReason: "not_planned",
        closedAt: "2026-09-22T08:10:00Z",
      },
    });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Not planned"));
    expect(document.body.textContent).toContain("Closed 2h ago");
    expect(document.querySelector("svg.lucide-circle-slash")).not.toBeNull();
    expect(document.querySelector("svg.lucide-git-pull-request-closed")).toBeNull();
  });

  it("paints a file by name, path and commit without ever showing its content", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: GITHUB_STORY_FILE });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain(GITHUB_STORY_FILE.path));
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("Editor.svelte");
    expect(text).toContain("dev");
    expect(text).toContain("Svelte · 12.4 KB");
    expect(text).toContain("Last commit 2h ago");
    expect(document.querySelector("svg.lucide-file-code")).not.toBeNull();
  });

  it("keeps a line range on the file card's GitHub destination", async () => {
    const { adapter } = createAdapter();
    const url = `${GITHUB_STORY_FILE.url}#L10-L24`;
    mountReference({ adapter, details: { ...GITHUB_STORY_FILE, url } });
    openPreview();

    await vi.waitFor(() =>
      expect(
        document.querySelector(`a[aria-label="Open ${GITHUB_STORY_FILE.title} in GitHub"]`),
      ).not.toBeNull(),
    );
    for (const link of document.querySelectorAll("a")) expect(link.href).toBe(url);
  });

  it("shows a finished timestamp for a successful job", async () => {
    const { adapter } = createAdapter();
    mountReference({ adapter, details: { ...GITHUB_STORY_JOB, conclusion: "success" } });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Finished 2h ago"));
  });

  it("ticks active durations locally without asking the provider again", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const startedAt = new Date(Date.now() - 10_000).toISOString();
    const { adapter, requestRefresh } = createAdapter();
    mountReference({
      adapter,
      details: {
        ...RUNNING_RUN,
        startedAt,
        durationMs: null,
        jobs: [
          {
            ...GITHUB_STORY_RUN.jobs[0]!,
            status: "in_progress",
            conclusion: null,
            startedAt,
            durationMs: null,
          },
        ],
      },
    });
    openPreview();
    expect(requestRefresh).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => expect(document.body.textContent).toContain("10s"));
    await vi.advanceTimersByTimeAsync(2000);
    flushSync();
    expect(document.body.textContent).toContain("12s");
    expect(requestRefresh).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("asks for a refresh on the open cadence (open: %s)", async (open) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh } = createAdapter();
    mountReference({ adapter, details: RUNNING_RUN });
    if (open) openPreview();
    const atOpen = open ? 1 : 0;
    expect(requestRefresh).toHaveBeenCalledTimes(atOpen);

    await vi.advanceTimersByTimeAsync(open ? 30_000 : 60_000);
    expect(requestRefresh).toHaveBeenCalledTimes(atOpen + 1);
    expect(requestRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: "github", kind: "run", runId: 4819 }),
    );
    await vi.advanceTimersByTimeAsync(open ? 29_000 : 59_000);
    expect(requestRefresh).toHaveBeenCalledTimes(atOpen + 1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(requestRefresh).toHaveBeenCalledTimes(atOpen + 2);
  });

  it("asks once when a card opens and once more on every reopen", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh } = createAdapter();
    mountReference({ adapter, details: RUNNING_RUN });
    expect(requestRefresh).not.toHaveBeenCalled();

    openPreview();
    expect(requestRefresh).toHaveBeenCalledTimes(1);
    expect(requestRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: "github", kind: "run", runId: 4819 }),
    );

    await vi.advanceTimersByTimeAsync(29_000);
    expect(requestRefresh).toHaveBeenCalledTimes(1);

    await closePreview();
    openPreview();
    expect(requestRefresh).toHaveBeenCalledTimes(2);
  });

  it.each([GITHUB_STORY_RUN, GITHUB_STORY_JOB, { ...GITHUB_STORY_PR, state: "merged" as const }])(
    "never refreshes a $kind record that has finished",
    async (details) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const { adapter, requestRefresh } = createAdapter();
      mountReference({ adapter, details });
      openPreview();

      await vi.advanceTimersByTimeAsync(180_000);
      expect(requestRefresh).not.toHaveBeenCalled();
    },
  );

  it("swaps the chip icon when the record finishes and stops refreshing", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh } = createAdapter();
    const component = mountReference({ adapter, details: RUNNING_RUN });
    const trigger = document.querySelector("a");
    expect(trigger?.querySelector("svg")?.classList.contains("lucide-loader-circle")).toBe(true);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(requestRefresh).toHaveBeenCalledTimes(1);
    component.deliver(connectorRecordOf(GITHUB_STORY_RUN));
    flushSync();

    await vi.waitFor(() =>
      expect(trigger?.querySelector("svg")?.classList.contains("lucide-circle-x")).toBe(true),
    );
    await vi.advanceTimersByTimeAsync(180_000);
    expect(requestRefresh).toHaveBeenCalledTimes(1);
  });

  it("keeps static rows out of both reads and refreshes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh, resolve } = createAdapter();
    const component = mountReference({
      adapter,
      details: RUNNING_RUN,
      interactive: false,
      synced: false,
    });

    await vi.advanceTimersByTimeAsync(180_000);
    expect(resolve).not.toHaveBeenCalled();
    expect(requestRefresh).not.toHaveBeenCalled();

    component.activate();
    flushSync();
    await vi.waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(180_000);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("pauses refreshes while the document is hidden and stops them on unmount", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh } = createAdapter();
    const component = mountReference({ adapter, details: RUNNING_RUN });

    setVisibility("hidden");
    flushSync();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(requestRefresh).not.toHaveBeenCalled();

    setVisibility("visible");
    flushSync();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requestRefresh).toHaveBeenCalledTimes(1);

    mounted.splice(mounted.indexOf(component), 1);
    await unmount(component);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(requestRefresh).toHaveBeenCalledTimes(1);
  });

  it("stops after an inaccessible reference and keeps the failure private", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const { adapter, requestRefresh, resolve } = createAdapter();
    resolve.mockRejectedValue(
      Object.assign(new Error("secret upstream details"), {
        _tag: "ExternalReferenceDisconnected",
      }),
    );
    mountReference({ adapter, details: GITHUB_STORY_RUN, synced: false });
    openPreview();

    await vi.waitFor(() => expect(document.body.textContent).toContain("Connect or reconnect"));
    expect(document.body.textContent).not.toContain("secret upstream details");
    await vi.advanceTimersByTimeAsync(180_000);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(requestRefresh).not.toHaveBeenCalled();
    await closePreview();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});
