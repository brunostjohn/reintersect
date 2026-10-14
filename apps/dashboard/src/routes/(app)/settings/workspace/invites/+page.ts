import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { Array, Option } from "effect";

const KEPT_PARAMS = ["invite", "landing", "circle"] as const;

export const load: PageLoad = ({ url }) => {
  const kept = Array.filterMap(KEPT_PARAMS, (key) =>
    Option.fromNullable(url.searchParams.get(key)).pipe(Option.map((value) => [key, value])),
  );
  const search = new URLSearchParams([["filter", "pending"], ...kept]);

  redirect(302, `/settings/workspace/members?${search}`);
};
