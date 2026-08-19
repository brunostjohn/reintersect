import type { Component } from "svelte";
import type { Attachment } from "svelte/attachments";
import { getContext, setContext } from "svelte";

export interface RichContentAction {
  readonly id: string;
  readonly label: string;
  readonly icon: Component<{ class?: string }>;
  readonly enabled: boolean;
  /**
   * Starts synchronously and may finish asynchronously. The registering node owns
   * feedback and error reporting so clipboard work stays inside the user gesture.
   */
  readonly execute: () => unknown | Promise<unknown>;
}

export type RichContentActionFactory = () => readonly RichContentAction[];

interface RichContentActionRegistration {
  readonly getActions: RichContentActionFactory;
}

/**
 * Associates interactive TipTap node roots with the actions they currently expose.
 * Weak keys keep detached editor/node-view DOM collectible, while resolution is
 * clamped to the post, reply, or message that received the context-menu event.
 */
export class RichContentActionRegistry {
  readonly #registrations = new WeakMap<Element, RichContentActionRegistration>();

  register = (element: Element, getActions: RichContentActionFactory): (() => void) => {
    const registration = { getActions };
    this.#registrations.set(element, registration);

    return () => {
      if (this.#registrations.get(element) === registration) {
        this.#registrations.delete(element);
      }
    };
  };

  resolve = (target: Element, boundary: HTMLElement): readonly RichContentAction[] => {
    let current: Element | null = target;

    while (current && boundary.contains(current)) {
      const registration = this.#registrations.get(current);
      if (registration) return registration.getActions();
      if (current === boundary) break;
      current = current.parentElement;
    }

    return [];
  };
}

const RICH_CONTENT_ACTION_REGISTRY_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/rich-content-action-registry",
);

export const setRichContentActionRegistry = (
  registry = new RichContentActionRegistry(),
): RichContentActionRegistry => {
  setContext(RICH_CONTENT_ACTION_REGISTRY_KEY, registry);
  return registry;
};

export const getRichContentActionRegistry = (): RichContentActionRegistry | undefined =>
  getContext<RichContentActionRegistry | undefined>(RICH_CONTENT_ACTION_REGISTRY_KEY);

/** Captures the optional registry during component setup and registers an element attachment. */
export const useRichContentActions = (getActions: RichContentActionFactory): Attachment => {
  const registry = getRichContentActionRegistry();
  return (element) => registry?.register(element, getActions);
};
