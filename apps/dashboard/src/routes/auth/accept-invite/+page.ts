import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";
import { browser } from "$app/environment";

export const load: PageLoad = ({ url: { searchParams } }) => {
  const id = searchParams.get("id");

  if (!id) {
    throw redirect(400, "/auth?er=noinvite");
  }

  if (browser) {
    window.localStorage.setItem("reintersect::pendingInviteId", id);
  }

  return {
    id,
  };
};
