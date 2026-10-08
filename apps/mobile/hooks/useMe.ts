import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useMe = () => {
  const [me] = useQuery(queries.people.meMember());
  return { me, isAdminOrOwner: me?.role === "admin" || me?.role === "owner" };
};
