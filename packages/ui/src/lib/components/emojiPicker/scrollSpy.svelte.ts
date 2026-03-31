import type { Attachment } from "svelte/attachments";
import { watch } from "runed";
import { SvelteSet } from "svelte/reactivity";

interface ScrollSpyOptions {
  root?: Element | Document | null;
  rootMargin?: string;
  threshold?: number | number[];
}

class ScrollSpy {
  #targets = new SvelteSet<Element>();
  #activeTargets = new SvelteSet<Element>();
  #observer: IntersectionObserver | null = $state(null);
  #lastActiveTarget: Element | null = $state(null);

  constructor(options: () => ScrollSpyOptions) {
    watch(options, (options) => {
      this.#observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.#setTargetActive(entry.target);
          } else {
            this.#setTargetUnactive(entry.target);
          }
        }
      }, options);

      return () => {
        this.#observer?.disconnect();
        this.#observer = null;
      };
    });
  }

  #setTargetActive(target: Element) {
    this.#activeTargets.delete(target);
    this.#activeTargets.add(target);
    this.#lastActiveTarget = target;
  }

  #setTargetUnactive(target: Element) {
    this.#activeTargets.delete(target);
    if (this.#lastActiveTarget === target) {
      this.#lastActiveTarget = null;
    }
  }

  get lastActiveTarget() {
    return this.#lastActiveTarget;
  }

  get amount() {
    return this.#targets.size;
  }

  get targets() {
    return this.#targets;
  }

  get activeTargets() {
    return this.#activeTargets;
  }

  get lastActiveId() {
    return this.#lastActiveTarget?.id ?? null;
  }

  isActive(target: Element) {
    if (this.#activeTargets.has(target)) return true;
    if (!this.#targets.has(target)) return null;
    return false;
  }

  get spy(): Attachment {
    return (node) => {
      this.#targets.add(node);
      this.#observer?.observe(node);

      return () => {
        this.#targets.delete(node);
        this.#observer?.unobserve(node);
      };
    };
  }
}

export type ScrollSpyObserver = ReturnType<typeof useScrollSpy>;

export const useScrollSpy = (options: () => ScrollSpyOptions) => new ScrollSpy(options);
