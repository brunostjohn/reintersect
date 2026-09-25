export const getActivityTargets = (viewport: HTMLElement) => {
  const bounds = viewport.getBoundingClientRect();
  const middle = (bounds.top + bounds.bottom) / 2;
  const rows = Array.from(viewport.querySelectorAll<HTMLElement>("[data-sidebar-activity]"))
    .filter((node) => !node.closest('[hidden], [data-collapsible-content][data-state="closed"]'))
    .flatMap((node) => {
      const unread = node.dataset.sidebarUnread === "true";
      const ambient = node.dataset.sidebarAmbient === "true";
      const rect = node.getBoundingClientRect();

      if (!(unread || ambient) || rect.height === 0) return [];

      return [{ node, unread, center: (rect.top + rect.bottom) / 2 }];
    });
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
    above: viewport.scrollTop > 1 ? hidden.find(({ center }) => center < bounds.top) : undefined,
    below:
      viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1
        ? hidden.find(({ center }) => center > bounds.bottom)
        : undefined,
  };
};
