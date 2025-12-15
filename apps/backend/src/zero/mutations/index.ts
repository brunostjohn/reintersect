import { defineMutators } from "@rocicorp/zero";
import { commentClientMutators } from "./client";

export const clientMutators = defineMutators({
  comment: commentClientMutators,
});
