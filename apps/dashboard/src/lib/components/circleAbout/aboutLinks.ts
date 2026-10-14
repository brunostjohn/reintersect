import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { page } from "$app/state";
import { isPlainClick } from "./circleCard";

export const circleSettingsHref = (slug: string) => resolve(`/settings/circle/${slug}`);

export const circleGeneralSettingsHref = (slug: string) =>
  resolve(`/settings/circle/${slug}/general`);

export const circleMembersSettingsHref = (slug: string) =>
  resolve(`/settings/circle/${slug}/members`);

export const openSettingsLink = (event: MouseEvent) => {
  if (!(event.currentTarget instanceof HTMLAnchorElement && isPlainClick(event))) return;

  event.preventDefault();
  void goto(event.currentTarget.href, {
    state: { settingsReturnMeToUrl: `${page.url.pathname}${page.url.search}` },
  });
};
