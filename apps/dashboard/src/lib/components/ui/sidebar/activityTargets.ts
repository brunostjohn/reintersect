const activityRows = (viewport: HTMLElement) =>
  Array.from(viewport.querySelectorAll<HTMLElement>("[data-sidebar-activity]"))
    .filter((node) => !node.closest('[hidden], [data-collapsible-content][data-state="closed"]'))
    .flatMap((node) => {
      const unread = node.dataset.sidebarUnread === "true";
      const ambient = node.dataset.sidebarAmbient === "true";
      const rect = node.getBoundingClientRect();

      if (!(unread || ambient) || rect.height === 0) return [];

      return [{ node, unread, center: (rect.top + rect.bottom) / 2 }];
    });

const scrolledFromTop = (viewport: HTMLElement) => viewport.scrollTop > 1;

const scrolledFromBottom = (viewport: HTMLElement) =>
  viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1;

const scanActivity = (viewport: HTMLElement) => ({
  bounds: viewport.getBoundingClientRect(),
  rows: activityRows(viewport),
  fromTop: scrolledFromTop(viewport),
  fromBottom: scrolledFromBottom(viewport),
});

type ActivityScan = ReturnType<typeof scanActivity>;

const targetsOf = ({ bounds, rows, fromTop, fromBottom }: ActivityScan) => {
  const middle = (bounds.top + bounds.bottom) / 2;
  const visibleIds = new Set(
    rows
      .filter(({ center }) => center >= bounds.top && center <= bounds.bottom)
      .map(({ node }) => node.dataset.sidebarActivity),
  );
  const hidden = rows
    .filter(({ node }) => !visibleIds.has(node.dataset.sidebarActivity))
    .sort(
      (a, b) =>
        Number(b.unread) - Number(a.unread) ||
        Math.abs(a.center - middle) - Math.abs(b.center - middle),
    );

  return {
    above: fromTop ? hidden.find(({ center }) => center < bounds.top) : undefined,
    below: fromBottom ? hidden.find(({ center }) => center > bounds.bottom) : undefined,
  };
};

const reachOf = ({ bounds, rows, fromTop, fromBottom }: ActivityScan) => {
  const farthest = (distances: ReadonlyArray<number>) => Math.max(0, ...distances);

  return {
    above: fromTop ? farthest(rows.map(({ center }) => bounds.top - center)) : 0,
    below: fromBottom ? farthest(rows.map(({ center }) => center - bounds.bottom)) : 0,
  };
};

export const getActivityTargets = (viewport: HTMLElement) => targetsOf(scanActivity(viewport));

export const readActivity = (viewport: HTMLElement) => {
  const scan = scanActivity(viewport);

  return { bounds: scan.bounds, targets: targetsOf(scan), reach: reachOf(scan) };
};

export type ActivityDirection = "above" | "below";

interface ActivityLeadCandidate {
  readonly unread: boolean;
  readonly distance: number;
}

interface PickActivityLeadOptions {
  readonly current: ActivityDirection | null;
  readonly above: ActivityLeadCandidate | undefined;
  readonly below: ActivityLeadCandidate | undefined;
}

const outranks = (candidate: ActivityLeadCandidate, other: ActivityLeadCandidate) =>
  candidate.unread === other.unread ? candidate.distance <= other.distance : candidate.unread;

export const pickActivityLead = ({ current, above, below }: PickActivityLeadOptions) => {
  const candidates = { above, below };

  if (current !== null && candidates[current] !== undefined) return current;
  if (above && below) return outranks(above, below) ? "above" : "below";
  if (above) return "above";
  if (below) return "below";

  return null;
};
