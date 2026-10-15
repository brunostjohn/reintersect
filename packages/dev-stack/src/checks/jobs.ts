import type { CheckSelection } from "#checks/types";

export const affectedJobs = (selection: CheckSelection | null) => {
  const names = new Set(selection?.projects.map((project) => project.name));
  const affects = (...projects: readonly string[]) =>
    !selection || projects.some((project) => names.has(`@reintersect/${project}`));

  return {
    build: !selection || selection.projects.some((project) => Boolean(project.scripts.build)),
    preview: affects("preview-url-proxy", "backend", "effect"),
    rsvp: affects("rsvp-mail-worker"),
    dashboard: affects("dashboard", "backend", "background-jobs", "dev-stack"),
    shared: affects("shared", "backend", "background-jobs", "dev-stack"),
    perf: affects("dashboard", "backend", "background-jobs", "dev-stack"),
  };
};
