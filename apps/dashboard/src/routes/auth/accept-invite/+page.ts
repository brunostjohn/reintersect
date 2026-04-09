import type { PageLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { browser } from "$app/environment";

export const load: PageLoad = ({ url: { searchParams } }) => {
  const id = searchParams.get("id");
  const email = searchParams.get("email") || undefined;

  if (!id) {
    throw redirect(400, "/auth?er=noinvite");
  }

  if (browser) {
    window.localStorage.setItem("reintersect::pendingInviteId", id);
  }

  return {
    id,
    email,
  };
};
