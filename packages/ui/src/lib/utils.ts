import type { ReadableBox, WritableBox } from "svelte-toolbelt";
import { mergeProps as mergePropsWithoutSymbols } from "bits-ui";
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type {
  WithChildren,
  WithElementRef,
  WithoutChildren,
  WithoutChildrenOrChild,
} from "bits-ui";

// bits-ui's mergeProps (svelte-toolbelt 0.7) iterates string keys only, silently dropping
// symbol-keyed props — including `createAttachmentKey()` attachments — from every argument
// after the first. Reapply them so merged trigger props keep their attachments.
export const mergeProps: typeof mergePropsWithoutSymbols = (...args) => {
  const merged: Record<symbol, unknown> = mergePropsWithoutSymbols(...args);

  for (const props of args) {
    if (!props) continue;
    for (const key of Object.getOwnPropertySymbols(props)) {
      const value = (props as Record<symbol, unknown>)[key];
      if (value !== undefined) {
        merged[key] = value;
      }
    }
  }

  return merged as never;
};

export type Box<T> = ReadableBox<T> | WritableBox<T>;

export type WritableBoxedValues<T> = {
  [K in keyof T]: WritableBox<T[K]>;
};

export type ReadableBoxedValues<T> = {
  [K in keyof T]: ReadableBox<T[K]>;
};

type ReducedEvent = Pick<Event, "stopImmediatePropagation" | "stopPropagation" | "preventDefault">;

export const createNonPropagatingHandler =
  <E extends ReducedEvent>(fn: (e: E) => void | (() => void) | Promise<void>) =>
  (e: E) => {
    e.stopImmediatePropagation();
    e.stopPropagation();
    e.preventDefault();
    void fn(e);
  };
