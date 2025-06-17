import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import type { InferOutput } from "$lib/backendClient";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";
import RoleSelect from "./RoleSelect.svelte";
import DataTableActions from "./DataTableActions.svelte";

type TeamMembers = InferOutput["team"][":slug"]["members"]["get"];

export const membersTableColumns = (
  slug: string,
  limit: number,
  page: number
): ColumnDef<TeamMembers["members"][number]>[] => [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row.original.user.firstName!,
        lastName: row.original.user.lastName!,
        image: row.original.user.imageUrl ?? undefined,
        id: row.original.id,
      }),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row.original.user.email,
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original.role,
        id: row.original.member.id,
        teamMemberId: row.original.id,
        slug,
        limit,
        page,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) =>
      renderComponent(DataTableActions, {
        id: row.original.member.id,
        teamMemberId: row.original.id,
        slug,
        limit,
        page,
      }),
  },
];

export { default as MembersTable } from "./DataTable.svelte";
