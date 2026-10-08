import { haptics } from "@/lib/haptics";

interface ResultToastOptions {
  kind: "success" | "error";
  title: string;
  detail?: string;
}

interface LoadingToastOptions {
  kind: "loading";
  title: string;
  detail?: string;
  until: Promise<unknown>;
}

export type ToastOptions = ResultToastOptions | LoadingToastOptions;

export type Toast = ToastOptions & { id: number };

type ToastListener = (toast: Toast) => void;

const listeners = new Set<ToastListener>();
const counter = { value: 0 };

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
  for (const listener of listeners) {
    listener(toast);
  }
};
