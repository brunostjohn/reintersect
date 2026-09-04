import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";

export const load: PageLoad = ({ url }) => {
  redirect(302, `/settings/workspace/agents/connectors/add${url.search}`);
};
