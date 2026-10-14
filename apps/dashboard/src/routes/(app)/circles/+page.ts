import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";

export const load: PageLoad = ({ url }) => {
  redirect(307, `${resolve("/circles/all")}${url.search}`);
};
