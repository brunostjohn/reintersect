import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = ({ url: { searchParams } }) => {
  const id = searchParams.get("id");

  if (!id) {
    throw error(400, "Invalid invitation link");
  }

  return {
    id,
  };
};
