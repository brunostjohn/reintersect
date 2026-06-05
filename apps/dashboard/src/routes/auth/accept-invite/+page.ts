import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";

export const load: PageLoad = ({ url: { searchParams } }) => {
  const id = searchParams.get("id");
  const email = searchParams.get("email") || undefined;

  if (!id) {
    throw redirect(400, "/auth?er=noinvite");
  }

  return {
    id,
    email,
  };
};
