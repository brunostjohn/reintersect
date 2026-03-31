import type { ReadableBox, WritableBox } from "svelte-toolbelt";
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export { mergeProps } from "bits-ui";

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
