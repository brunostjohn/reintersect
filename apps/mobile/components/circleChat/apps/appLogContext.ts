import type { ChatFocus } from "@/components/circleChat/machine/types";
import type { AppLogActions } from "./useAppLogActions";
import type { AppStreamSubscriptions } from "./useAppStreamSubscriptions";
import { createContext, useContext } from "react";

export interface AppLogContextValue {
  readonly teamId: string;
  readonly now: number;
  readonly writable: boolean;
  readonly actions: AppLogActions;
  readonly subscriptions: AppStreamSubscriptions;
  readonly focus: ChatFocus;
  readonly expanded: ReadonlySet<string>;
  readonly toggleExpanded: (key: string) => void;
}

export const AppLogContext = createContext<AppLogContextValue | null>(null);

export const useAppLogContext = () => {
  const value = useContext(AppLogContext);
  if (value === null) throw new Error("useAppLogContext requires AppLogContext");

  return value;
};
