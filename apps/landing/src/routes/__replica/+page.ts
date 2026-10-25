import type { PageLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { dev } from "$app/environment";

export const load: PageLoad = () => {
  if (!dev) error(404, "Not found");
};
