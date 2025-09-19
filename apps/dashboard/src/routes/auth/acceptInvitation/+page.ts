import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = ({ url: { searchParams } }) => {
  const id = searchParams.get("id");

  if (!id) {
    /// TODO: SHOW A TOAST WHEN THIS HAPPENS
    throw redirect(400, "/auth?er=noinvite");
  }

  return {
    id,
  };
};
