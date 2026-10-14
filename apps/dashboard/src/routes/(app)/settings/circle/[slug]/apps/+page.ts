import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";

export const load: PageLoad = ({ params, url }) => {
  redirect(302, `/settings/circle/${params.slug}/webhooks${url.search}`);
};
