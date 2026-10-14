import type { NavigationType } from "@sveltejs/kit";

export type ActivitySelectionOrigin = "auto" | "user" | "link" | "restored";

export interface ActivityArrivalOptions {
  readonly routerNavigation: NavigationType | null;
  readonly documentNavigation: NavigationTimingType | undefined;
}

const enteredByDocument = (routerNavigation: NavigationType | null) =>
  routerNavigation === null || routerNavigation === "enter";

const documentRestored = (documentNavigation: NavigationTimingType | undefined) =>
  documentNavigation === "reload" || documentNavigation === "back_forward";

export const activityArrivalOrigin = ({
  routerNavigation,
  documentNavigation,
}: ActivityArrivalOptions) => {
  if (routerNavigation === "popstate") return "restored";
  if (enteredByDocument(routerNavigation) && documentRestored(documentNavigation)) {
    return "restored";
  }

  return "link";
};

export interface ActivitySelectionOpenedOptions {
  readonly origin: ActivitySelectionOrigin;
  readonly live: boolean;
}

export const activitySelectionOpened = ({ origin, live }: ActivitySelectionOpenedOptions) =>
  live && (origin === "user" || origin === "link");
