import { waitForPassportFonts } from "#render/fonts.ts";

const LINE_FIT_PROPERTY = "--line-fit";

const FIT_SLACK = 0.98;

const lineWidthPx = (element: HTMLElement, text: string) => {
  const probe = element.ownerDocument.createElement("span");

  probe.style.cssText = "position: absolute; visibility: hidden; white-space: nowrap";
  probe.textContent = text;
  element.append(probe);

  const { width } = probe.getBoundingClientRect();

  probe.remove();

  return width;
};

export const fitLine = (text: string) => (element: HTMLElement) => {
  const slot = { frame: 0, live: true };

  const measure = () => {
    const available = element.getBoundingClientRect().width;

    if (!slot.live || available === 0) return;

    const width = lineWidthPx(element, text);
    const fontPx = Number.parseFloat(getComputedStyle(element).fontSize);

    if (width === 0 || !Number.isFinite(fontPx)) return;

    const fitted = `${Math.floor((available * FIT_SLACK * fontPx) / width)}px`;

    if (element.style.getPropertyValue(LINE_FIT_PROPERTY) !== fitted) {
      element.style.setProperty(LINE_FIT_PROPERTY, fitted);
    }
  };

  const schedule = () => {
    cancelAnimationFrame(slot.frame);
    slot.frame = requestAnimationFrame(measure);
  };

  const observer = new ResizeObserver(schedule);

  observer.observe(element);
  measure();
  void waitForPassportFonts(element.ownerDocument.fonts).then(schedule, schedule);

  return () => {
    slot.live = false;
    cancelAnimationFrame(slot.frame);
    observer.disconnect();
  };
};
