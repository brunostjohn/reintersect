import type { PulseDriverConfig } from "#lib/components/borderBeam/vendor/styles.js";

const TWO_PI = Math.PI * 2;

const pingPong = (phase: number) => (1 - Math.cos(TWO_PI * phase)) / 2;

export const primePulse = (
  element: HTMLElement,
  { oscillators, hue }: PulseDriverConfig,
  seconds: number,
) => {
  for (const { prop, a, b, period, delay, unit } of oscillators) {
    const value = a + (b - a) * pingPong((seconds - delay) / period);
    element.style.setProperty(prop, unit === "px" ? `${value.toFixed(2)}px` : value.toFixed(4));
  }

  if (!hue) return;

  const { prop, range, period, continuous } = hue;
  const value = continuous
    ? ((seconds / period) % 1) * range
    : -range + 2 * range * pingPong(seconds / period);
  element.style.setProperty(prop, `${value.toFixed(2)}deg`);
};
