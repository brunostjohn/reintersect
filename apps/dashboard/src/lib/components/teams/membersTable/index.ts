import type { QueryResultType, TeamRole, TeamVisibility } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ColumnDef } from "@tanstack/table-core";
import { m } from "@reintersect/copy/messages";
import { renderComponent } from "@reintersect/ui";
import DataTableActions from "$lib/components/teams/membersTable/DataTableActions.svelte";
import EmailCell from "$lib/components/teams/membersTable/EmailCell.svelte";
import RoleSelect from "$lib/components/teams/membersTable/RoleSelect.svelte";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";

export const membersTableColumns = (
  slug: string,
  visibility: TeamVisibility,
  myRole: TeamRole,
): ColumnDef<QueryResultType<typeof queries.circles.members>[number]>[] => [
  {
    accessorKey: "user",
    header: m.common_labels_user(),
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row?.original?.member?.user?.firstName ?? "",
        lastName: row?.original?.member?.user?.lastName ?? "",
        id: row.original?.member?.id ?? "",
        user: row.original?.member?.user ?? null,
      }),
  },
  {
    accessorKey: "email",
    header: m.common_forms_email(),
    cell: ({ row }) =>
      renderComponent(EmailCell, {
        email: row?.original?.member?.user?.email ?? "",
      }),
  },
  {
    accessorKey: "role",
    header: m.common_labels_role(),
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original?.role,
        id: row.original?.member?.id ?? "",
        slug,
        myRole,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) =>
      renderComponent(DataTableActions, {
        id: row.original?.member?.id ?? "",
        memberRole: row.original.role,
        slug,
        visibility,
      }),
  },
];

export { default as MembersTable } from "./DataTable.svelte";
