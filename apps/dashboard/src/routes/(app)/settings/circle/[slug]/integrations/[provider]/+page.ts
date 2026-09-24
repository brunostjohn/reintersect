import type { PageLoad } from "./$types";
import { error } from "@sveltejs/kit";
import { providerFromParam } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";

export const load: PageLoad = ({ params }) => {
  const provider = providerFromParam(params.provider);

  if (provider === null) error(404, "That integration doesn't exist.");

  return { provider };
};
