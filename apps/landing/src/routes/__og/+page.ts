import type { PageLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { dev } from "$app/environment";
import { isOgCardId } from "$lib/components/og/cards";

export const load: PageLoad = ({ url }) => {
  if (!dev) error(404, "Not found");

  const card = url.searchParams.get("card") ?? "home";
  if (!isOgCardId(card)) error(404, "Not found");

  return { card };
};
