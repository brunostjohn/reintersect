import type { CheckSelection } from "#checks/types";
import { describe, expect, it } from "@effect/vitest";
import { affectedJobs } from "#checks/jobs";

const selection = (names: readonly string[]): CheckSelection => ({
  base: "base",
  changed: [],
  related: [],
  full: [],
  reasons: [],
  projects: names.map((name) => ({
    name: `@reintersect/${name}`,
    directory: `apps/${name}`,
    path: `/repo/apps/${name}`,
    scripts: {},
  })),
});

describe("affected jobs", () => {
  it("runs everything when selection failed and nothing expensive for docs only", () => {
    expect(Object.values(affectedJobs(null)).every(Boolean)).toBe(true);
    expect(Object.values(affectedJobs(selection([]))).some(Boolean)).toBe(false);
  });

  it("keeps unrelated app changes out of browser and proxy jobs", () => {
    expect(affectedJobs(selection(["rsvp-mail-worker"]))).toEqual({
      build: false,
      preview: false,
      rsvp: true,
      dashboard: false,
      shared: false,
      perf: false,
    });
    expect(affectedJobs(selection(["preview-url-proxy"]))).toEqual({
      build: false,
      preview: true,
      rsvp: false,
      dashboard: false,
      shared: false,
      perf: false,
    });
  });

  it("keeps runtime and stack changes covered beyond frontend imports", () => {
    expect(affectedJobs(selection(["background-jobs", "dashboard"]))).toEqual({
      build: false,
      preview: false,
      rsvp: false,
      dashboard: true,
      shared: true,
      perf: true,
    });
    expect(affectedJobs(selection(["dev-stack"]))).toEqual({
      build: false,
      preview: false,
      rsvp: false,
      dashboard: true,
      shared: true,
      perf: true,
    });
    for (const runtime of ["backend", "background-jobs"]) {
      const jobs = affectedJobs(selection([runtime]));
      expect(jobs.dashboard).toBe(true);
      expect(jobs.shared).toBe(true);
      expect(jobs.perf).toBe(true);
    }
    expect(affectedJobs(selection(["effect"])).preview).toBe(true);
    expect(affectedJobs(selection(["backend"])).preview).toBe(true);
  });

  it("allocates builds only when an affected workspace owns one", () => {
    const selected = selection(["rsvp-mail-worker"]);
    expect(
      affectedJobs({
        ...selected,
        projects: selected.projects.map((project) => ({
          ...project,
          scripts: { build: "wrangler deploy --dry-run" },
        })),
      }).build,
    ).toBe(true);
  });
});
