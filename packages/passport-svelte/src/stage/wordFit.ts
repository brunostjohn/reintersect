import { waitForPassportFonts } from "#render/fonts.ts";

const WORD_FIT_PROPERTY = "--word-fit";

const FIT_SLACK = 0.98;

const widestWordPx = (element: HTMLElement, words: readonly string[]) => {
  const probe = element.ownerDocument.createElement("span");

  probe.style.cssText = "position: absolute; visibility: hidden; white-space: pre";
  element.append(probe);

  const widths = words.map((word) => {
    probe.textContent = word;

    return probe.getBoundingClientRect().width;
  });

  probe.remove();

  return Math.max(0, ...widths);
};

export const fitWords = (text: string) => (element: HTMLElement) => {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const slot = { frame: 0, live: true };

  const measure = () => {
    const available = element.getBoundingClientRect().width;

    if (!slot.live || available === 0) return;

    const widest = widestWordPx(element, words);
    const fontPx = Number.parseFloat(getComputedStyle(element).fontSize);

    if (widest === 0 || !Number.isFinite(fontPx)) return;

    const fitted = `${Math.floor((available * FIT_SLACK * fontPx) / widest)}px`;

    if (element.style.getPropertyValue(WORD_FIT_PROPERTY) !== fitted) {
      element.style.setProperty(WORD_FIT_PROPERTY, fitted);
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
