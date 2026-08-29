import type { Attachment } from "svelte/attachments";
import { describe, expect, it, vi } from "vitest";
import { startShimmerSweep, syncShimmerPhase } from "./attachments";

const makeAnimation = (animationName: string, duration: number | string = 2000) => ({
  animationName,
  startTime: null as number | null,
  currentTime: null as number | null,
  effect: { getComputedTiming: () => ({ duration }) },
});

const makeNode = (animations: unknown[]) => ({
  animations,
  getAnimations: () => animations,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

const attach = (attachment: Attachment<HTMLElement>, node: ReturnType<typeof makeNode>) =>
  attachment(node as unknown as HTMLElement);

describe("syncShimmerPhase", () => {
  it("pins the shimmer to the document timeline so separate elements stay in lockstep", () => {
    const shimmer = makeAnimation("tw-shimmer");

    attach(syncShimmerPhase, makeNode([shimmer]));

    expect(shimmer.startTime).toBe(0);
  });

  it("leaves animations that are not the shimmer alone", () => {
    const popIn = makeAnimation("pop-in", 360);

    attach(syncShimmerPhase, makeNode([popIn]));

    expect(popIn.startTime).toBeNull();
  });
});

describe("startShimmerSweep", () => {
  it("starts the sweep with the highlight at the element's left edge", () => {
    const shimmer = makeAnimation("tw-shimmer", 2000);

    attach(startShimmerSweep, makeNode([shimmer]));

    expect(shimmer.currentTime).toBe(1000);
    expect(shimmer.startTime).toBeNull();
  });

  it("takes the phase from the animation's own duration", () => {
    const shimmer = makeAnimation("tw-shimmer", 900);

    attach(startShimmerSweep, makeNode([shimmer]));

    expect(shimmer.currentTime).toBe(450);
  });

  it("leaves an animation whose duration is not a number alone", () => {
    const shimmer = makeAnimation("tw-shimmer", "auto");

    attach(startShimmerSweep, makeNode([shimmer]));

    expect(shimmer.currentTime).toBeNull();
  });

  it("leaves animations that are not the shimmer alone", () => {
    const popIn = makeAnimation("pop-in", 360);

    attach(startShimmerSweep, makeNode([popIn]));

    expect(popIn.currentTime).toBeNull();
  });
});

describe("shimmer phase attachments", () => {
  it("phases an animation that only starts after the element attaches", () => {
    const shimmer = makeAnimation("tw-shimmer");
    const node = makeNode([]);

    attach(startShimmerSweep, node);
    node.animations.push(shimmer);
    const [, onAnimationStart] = node.addEventListener.mock.calls[0];
    onAnimationStart();

    expect(shimmer.currentTime).toBe(1000);
  });

  it("removes its listener on teardown", () => {
    const node = makeNode([]);

    attach(syncShimmerPhase, node)?.();

    expect(node.removeEventListener).toHaveBeenCalledWith("animationstart", expect.any(Function));
  });

  it("does nothing where getAnimations is unavailable", () => {
    const node = { addEventListener: vi.fn(), removeEventListener: vi.fn() };

    expect(() => syncShimmerPhase(node as unknown as HTMLElement)).not.toThrow();
    expect(node.addEventListener).not.toHaveBeenCalled();
  });
});
