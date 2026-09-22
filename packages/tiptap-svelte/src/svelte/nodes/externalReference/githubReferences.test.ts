// @vitest-environment jsdom

import type { GithubReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import { ExternalReferenceRateLimited } from "@reintersect/effect/schema";
import { focusManager } from "@tanstack/query-core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import GithubActionJobs from "./GithubActionJobs.svelte";
import Harness from "./GithubHarness.test.svelte";
import {
  GITHUB_STORY_JOB,
  GITHUB_STORY_PR,
  GITHUB_STORY_REPOSITORY,
  GITHUB_STORY_RUN,
  GITHUB_STORY_WORKFLOW,
} from "./GithubStoryFixtures";

const device = vi.hoisted(() => ({ phone: false }));

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

vi.mock("@reintersect/ui", async () => {
  const { default: Primitive } = await import("./Primitive.test.svelte");

  return {
    cn: (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" "),
    Popover: { Root: Primitive, Trigger: Primitive, Content: Primitive },
    Drawer: { Root: Primitive, Trigger: Primitive, Content: Primitive, Title: Primitive },
    mergeProps: (...props: Array<Record<string, unknown>>) => Object.assign({}, ...props),
    useIsPhone: () => ({ current: device.phone }),
    useTimestamp: () => ({ time: "2h ago" }),
    Skeleton: Primitive,
  };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  device.phone = false;
  focusManager.setFocused(undefined);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const createAdapter = (details: GithubReferenceDetails) => {
  const fetchReference = vi.fn<() => Promise<GithubReferenceDetails>>().mockResolvedValue(details);
  const adapter: ExternalReferenceAdapter = {
    githubWorkspaceSettingsHref: "/settings/workspace/integrations",
    queryOptions: (target) => ({
      queryKey: ["workspace-1", target.identifier],
      queryFn: fetchReference,
      gcTime: 120_000,
      staleTime: 30_000,
      retry: false,
    }),
    resolve: fetchReference,
    scopeKey: () => "workspace-1",
  };

  return { adapter, fetchReference };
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

describe("GitHub references", () => {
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
    ).toEqual([
      "Running",
      "Running second",
      "Failure",
      "Cancelled",
      "Timed out",
      "Success",
      "Neutral",
      "Pending",
      "Waiting",
      "Skipped",
    ]);
    expect(jobs.map((job) => job.name)).toEqual(states.map(([name]) => name));
  });

  it.each([
    GITHUB_STORY_REPOSITORY,
    GITHUB_STORY_PR,
    GITHUB_STORY_WORKFLOW,
    GITHUB_STORY_RUN,
    GITHUB_STORY_JOB,
  ])(
    "warms mounted $kind metadata before hover and preserves its GitHub destination",
    async (details) => {
      const { adapter, fetchReference } = createAdapter(details);
      const component = mount(Harness, { target: document.body, props: { adapter, details } });
      mounted.push(component);
      flushSync();
      expect(fetchReference).not.toHaveBeenCalled();
      component.activate();
      flushSync();
      await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(1));
      openPreview();
      await vi.waitFor(() =>
        expect(
          document.querySelector(`a[aria-label="Open ${details.title} in GitHub"]`),
        ).not.toBeNull(),
      );
      expect(fetchReference).toHaveBeenCalledTimes(1);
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

  it("shows a finished timestamp for a successful job", async () => {
    const details = { ...GITHUB_STORY_JOB, conclusion: "success" };
    const { adapter } = createAdapter(details);
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    openPreview();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Finished 2h ago"));
  });

  it("ticks active durations locally without fetching and stops when the card closes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const startedAt = new Date(Date.now() - 10_000).toISOString();
    const details = {
      ...GITHUB_STORY_RUN,
      status: "in_progress",
      conclusion: null,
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
    };
    const { adapter, fetchReference } = createAdapter(details);
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    openPreview();
    await vi.waitFor(() => expect(document.body.textContent).toContain("10s"));
    await vi.advanceTimersByTimeAsync(2000);
    flushSync();
    expect(document.body.textContent).toContain("12s");
    expect(fetchReference).toHaveBeenCalledTimes(1);
    await closePreview();
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchReference).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("14s");
  });

  it.each([
    { open: true, state: "merged" },
    { open: false, state: "merged" },
    { open: true, state: "closed" },
    { open: false, state: "closed" },
  ] as const)("refreshes an open PR until $state (card open: $open)", async ({ open, state }) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = { ...GITHUB_STORY_PR, state: "open" as const };
    const { adapter, fetchReference } = createAdapter(details);
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    if (open) openPreview();
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(1));
    fetchReference.mockResolvedValue({ ...details, state });
    await vi.advanceTimersByTimeAsync(open ? 30_000 : 60_000);
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(2));
    flushSync();
    const icon = state === "merged" ? "lucide-git-merge" : "lucide-git-pull-request-closed";
    expect(document.querySelector("a")?.querySelector("svg")?.classList.contains(icon)).toBe(true);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(fetchReference).toHaveBeenCalledTimes(2);
  });

  it.each([GITHUB_STORY_RUN, GITHUB_STORY_JOB])(
    "refreshes active $kind while open, then stops at completion",
    async (completed) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const running = { ...completed, status: "in_progress", conclusion: null };
      const { adapter, fetchReference } = createAdapter(running);
      mounted.push(
        mount(Harness, {
          target: document.body,
          props: { adapter, details: running, interactive: true },
        }),
      );
      flushSync();
      openPreview();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Running"));
      fetchReference.mockResolvedValue(completed);
      await vi.advanceTimersByTimeAsync(30_000);
      await vi.waitFor(() => expect(document.body.textContent).toContain("Failed"));
      expect(fetchReference).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(fetchReference).toHaveBeenCalledTimes(2);
    },
  );

  it.each([GITHUB_STORY_RUN, GITHUB_STORY_JOB])(
    "refreshes a cached active $kind while closed and stops after completion",
    async (completed) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const running = { ...completed, status: "in_progress", conclusion: null };
      const { adapter, fetchReference } = createAdapter(running);
      mounted.push(
        mount(Harness, {
          target: document.body,
          props: { adapter, details: running, interactive: true },
        }),
      );
      flushSync();
      openPreview();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Running"));
      await closePreview();
      const trigger = document.querySelector("a");
      expect(trigger?.querySelector("svg")?.classList.contains("lucide-loader-circle")).toBe(true);
      fetchReference.mockResolvedValue(completed);
      await vi.advanceTimersByTimeAsync(60_000);
      await vi.waitFor(() =>
        expect(trigger?.querySelector("svg")?.classList.contains("lucide-circle-x")).toBe(true),
      );
      expect(fetchReference).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(fetchReference).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps static rows inactive and warms active rows before their first hover", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null };
    const { adapter, fetchReference } = createAdapter(details);
    const component = mount(Harness, { target: document.body, props: { adapter, details } });
    mounted.push(component);
    flushSync();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(fetchReference).not.toHaveBeenCalled();
    component.activate();
    flushSync();
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(1));
    expect(document.querySelector("a")?.getAttribute("aria-expanded")).toBe("false");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchReference).toHaveBeenCalledTimes(2);
  });

  it("does not repeatedly retry a failed metadata warm-up", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = GITHUB_STORY_RUN;
    const { adapter, fetchReference } = createAdapter(details);
    fetchReference.mockRejectedValue(
      Object.assign(new Error("Disconnected"), { _tag: "ExternalReferenceDisconnected" }),
    );
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(fetchReference).toHaveBeenCalledTimes(1);
  });

  it("pauses closed active polling when the window is hidden", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null };
    const { adapter, fetchReference } = createAdapter(details);
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    openPreview();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Running"));
    await closePreview();
    focusManager.setFocused(false);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(fetchReference).toHaveBeenCalledTimes(1);
  });

  it("removes active refreshes on unmount", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null };
    const { adapter, fetchReference } = createAdapter(details);
    const component = mount(Harness, {
      target: document.body,
      props: { adapter, details, interactive: true },
    });
    flushSync();
    openPreview();
    await vi.waitFor(() => expect(document.body.textContent).toContain("Running"));
    await closePreview();
    await unmount(component);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(fetchReference).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("resumes after a provider cooldown (open: %s)", async (open) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const details = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null };
    const { adapter, fetchReference } = createAdapter(details);
    mounted.push(
      mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
    );
    flushSync();
    if (open) openPreview();
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(1));
    fetchReference.mockRejectedValueOnce(
      new ExternalReferenceRateLimited({ message: "Limited", retryAt: Date.now() + 120_000 }),
    );
    await vi.advanceTimersByTimeAsync(open ? 30_000 : 60_000);
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(2));
    fetchReference.mockResolvedValue(GITHUB_STORY_RUN);
    await vi.advanceTimersByTimeAsync(open ? 89_000 : 59_000);
    expect(fetchReference).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(3));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(fetchReference).toHaveBeenCalledTimes(3);
  });

  it.each([true, false])(
    "recovers an initial transient failure with bounded retries (recovers: %s)",
    async (recovers) => {
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
      });
      const details = GITHUB_STORY_REPOSITORY;
      const { adapter, fetchReference } = createAdapter(details);
      fetchReference.mockRejectedValue(
        Object.assign(new Error("Temporary"), { _tag: "ExternalReferenceUnavailable" }),
      );
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
      );
      flushSync();
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchReference).toHaveBeenCalledTimes(1);
      if (recovers) fetchReference.mockResolvedValue(details);
      await vi.advanceTimersByTimeAsync(10_100);
      expect(fetchReference).toHaveBeenCalledTimes(recovers ? 2 : 3);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(fetchReference).toHaveBeenCalledTimes(recovers ? 2 : 3);
    },
  );

  it.each(["ExternalReferenceDisconnected", "ExternalReferenceNotFound"])(
    "stops active polling after %s",
    async (_tag) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      const details = { ...GITHUB_STORY_RUN, status: "in_progress", conclusion: null };
      const { adapter, fetchReference } = createAdapter(details);
      mounted.push(
        mount(Harness, { target: document.body, props: { adapter, details, interactive: true } }),
      );
      flushSync();
      openPreview();
      await vi.waitFor(() => expect(document.body.textContent).toContain("Running"));
      fetchReference.mockRejectedValue(
        Object.assign(new Error("secret upstream details"), { _tag }),
      );
      await vi.advanceTimersByTimeAsync(30_000);
      await vi.waitFor(() => expect(fetchReference).toHaveBeenCalledTimes(2));
      await vi.advanceTimersByTimeAsync(90_000);
      expect(fetchReference).toHaveBeenCalledTimes(2);
      expect(document.body.textContent).not.toContain("secret upstream details");
      if (_tag === "ExternalReferenceDisconnected") {
        expect(document.body.textContent).toContain("Connect or reconnect GitHub");
      }
      await closePreview();
      await vi.advanceTimersByTimeAsync(90_000);
      expect(fetchReference).toHaveBeenCalledTimes(2);
    },
  );
});
