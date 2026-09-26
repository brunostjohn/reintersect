export const centreRunningRow = (container: HTMLElement) => {
  const row = container.querySelector<HTMLElement>("[data-running]");
  if (row === null) return;

  container.scrollTop = Math.max(
    0,
    row.offsetTop - (container.clientHeight - row.offsetHeight) / 2,
  );
};
