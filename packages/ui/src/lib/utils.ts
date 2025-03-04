import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

import type { ReadableBox, WritableBox } from "svelte-toolbelt";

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
