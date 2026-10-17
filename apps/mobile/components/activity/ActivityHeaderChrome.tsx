import type { ReactNode } from "react";
import type { ActivityItemChrome } from "./useActivityItemChrome";
import { Stack } from "expo-router";
import { Children } from "react";

export interface ActivityHeaderChromeProps {
  chrome: ActivityItemChrome;
  children?: ReactNode;
}

export const ActivityHeaderChrome = ({ chrome, children }: ActivityHeaderChromeProps) => {
  if (!chrome.active && Children.toArray(children).length === 0) return null;

  return (
    <>
      <Stack.Toolbar placement="right">
        {chrome.toolbarItems}
        {children}
      </Stack.Toolbar>
      {chrome.sheet}
    </>
  );
};
