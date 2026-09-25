import type { PageLoad } from "./$types";
import { m } from "@reintersect/copy/messages";
import { error } from "@sveltejs/kit";
import { providerFromParam } from "$lib/components/ui/settings/parts/organisation/integrations/definitions";

export const load: PageLoad = ({ params }) => {
  const provider = providerFromParam(params.provider);

  if (provider === null) error(404, m.settings_workspace_integration_not_found());

  return { provider };
};
