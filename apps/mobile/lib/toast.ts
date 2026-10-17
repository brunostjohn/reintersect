import { haptics } from "@/lib/haptics";

export interface ToastAction {
  label: string;
  onPress: () => void;
}

interface ResultToastOptions {
  kind: "success" | "error";
  title: string;
  detail?: string;
  key?: string;
  durationMs?: number;
  action?: ToastAction;
}

interface LoadingToastOptions {
  kind: "loading";
  title: string;
  detail?: string;
  until: Promise<unknown>;
}

export type ToastOptions = ResultToastOptions | LoadingToastOptions;

export type Toast = ToastOptions & { id: number };

export type ToastEvent =
  | { readonly type: "show"; readonly toast: Toast }
  | { readonly type: "dismiss"; readonly key: string };

type ToastListener = (event: ToastEvent) => void;

const listeners = new Set<ToastListener>();
const counter = { value: 0 };

const emit = (event: ToastEvent) => {
  for (const listener of listeners) {
    listener(event);
  }
};

export const subscribeToToasts = (listener: ToastListener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const showToast = (options: ToastOptions) => {
  counter.value += 1;
  const toast: Toast = { ...options, id: counter.value };

  if (toast.kind !== "loading") haptics[toast.kind]();
  emit({ type: "show", toast });
};

export const dismissToast = (key: string) => emit({ type: "dismiss", key });
