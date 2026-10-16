import type { PageLoad } from "./$types";
import { installTargetOf } from "./installTarget";

export const load: PageLoad = ({ url }) => ({ target: installTargetOf(url.searchParams) });
