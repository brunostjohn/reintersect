const LOCKED_SVH_PROPERTY = "--locked-svh";

const measureSmallViewport = () => {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const { height } = probe.getBoundingClientRect();
  probe.remove();
  return height;
};

export const lockSmallViewport = (root: HTMLElement = document.documentElement) => {
  const state = { width: 0 };

  const lock = () => {
    const height = measureSmallViewport();
    if (!(Number.isFinite(height) && height > 0)) return;

    state.width = window.innerWidth;
    root.style.setProperty(LOCKED_SVH_PROPERTY, `${height / 100}px`);
  };

  const handleResize = () => {
    if (window.innerWidth !== state.width) lock();
  };

  lock();
  window.addEventListener("resize", handleResize);

  return () => {
    window.removeEventListener("resize", handleResize);
    root.style.removeProperty(LOCKED_SVH_PROPERTY);
  };
};
