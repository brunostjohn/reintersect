export const TESTIMONIAL_CENTRE_ROOT_MARGIN = "0px 0px -50% 0px";
export const TESTIMONIAL_CENTRE_THRESHOLD = 0.5;

export interface TestimonialRevealController {
  destroy: () => void;
}

interface TestimonialRevealOptions {
  section: HTMLElement;
  portrait: HTMLElement;
  payoff: HTMLElement;
}

export const createTestimonialReveal = ({
  section,
  portrait,
  payoff,
}: TestimonialRevealOptions): TestimonialRevealController => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const runtime = {
    done: false,
    centred: false,
    lineVisible: false,
    observers: [] as IntersectionObserver[],
  };

  const stopObserving = () => {
    runtime.done = true;
    runtime.observers.forEach((observer) => {
      observer.disconnect();
    });
    runtime.observers = [];
  };

  const settle = () => {
    section.dataset.reveal = "settled";
    stopObserving();
  };

  const check = () => {
    if (!runtime.done && runtime.centred && runtime.lineVisible) settle();
  };

  const handleCentre: IntersectionObserverCallback = ([entry]) => {
    runtime.centred =
      entry?.isIntersecting === true && entry.intersectionRatio >= TESTIMONIAL_CENTRE_THRESHOLD;
    check();
  };

  const handleLine: IntersectionObserverCallback = ([entry]) => {
    runtime.lineVisible = entry?.isIntersecting === true;
    check();
  };

  const handleMotionPreference = () => {
    if (reducedMotion.matches && !runtime.done) settle();
  };

  handleMotionPreference();

  if (!runtime.done) {
    const centre = new IntersectionObserver(handleCentre, {
      rootMargin: TESTIMONIAL_CENTRE_ROOT_MARGIN,
      threshold: TESTIMONIAL_CENTRE_THRESHOLD,
    });
    const line = new IntersectionObserver(handleLine, { threshold: 0 });
    centre.observe(portrait);
    line.observe(payoff);
    runtime.observers = [centre, line];
  }
  reducedMotion.addEventListener("change", handleMotionPreference);

  return {
    destroy: () => {
      stopObserving();
      reducedMotion.removeEventListener("change", handleMotionPreference);
    },
  };
};
