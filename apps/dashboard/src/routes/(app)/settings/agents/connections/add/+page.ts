import { redirect } from "@sveltejs/kit";

export const load = () => {
  redirect(301, "/settings/agents/connectors/add");
};
