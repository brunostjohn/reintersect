import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";

export const load: PageLoad = async ({ params: { id } }) => {
  if (id === "new") {
    redirect(307, resolve("/agents"));
  }

  return { id };
};
