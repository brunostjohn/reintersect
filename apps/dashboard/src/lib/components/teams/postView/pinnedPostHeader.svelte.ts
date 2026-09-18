interface PinnedPostHeaderOptions {
  scrollElement: HTMLElement | null;
  title: HTMLElement | undefined;
  header: HTMLElement | undefined;
  enabled: boolean;
}

export const pinnedPostHeader = (getOptions: () => PinnedPostHeaderOptions) => {
  let visible = $state(false);
  let viewportInset = $state(0);

  $effect(() => {
    const { scrollElement, title, header, enabled } = getOptions();
    visible = false;
    viewportInset = 0;
    if (!(enabled && scrollElement && title && header)) return;

    const measure = () => {
      const padding = Number.parseFloat(getComputedStyle(scrollElement).paddingTop) || 0;
      const top = scrollElement.getBoundingClientRect().top + padding;
      const scrolled = title.getBoundingClientRect().bottom < top + 8;
      visible = scrolled;
      viewportInset = scrolled ? padding + 12 + header.offsetHeight + 8 : 0;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollElement);
    observer.observe(title);
    observer.observe(header);
    scrollElement.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      scrollElement.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  });

  return {
    get visible() {
      return visible;
    },
    get viewportInset() {
      return viewportInset;
    },
  };
};
