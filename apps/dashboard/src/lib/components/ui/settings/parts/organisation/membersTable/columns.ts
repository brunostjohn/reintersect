import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ColumnDef } from "@tanstack/table-core";
import type { WorkspaceMemberDetails } from "./types";
import { m } from "@reintersect/copy/messages";
import { renderComponent } from "@reintersect/ui";
import DataTableActions from "$lib/components/ui/settings/parts/organisation/membersTable/dataTableActions.svelte";
import RoleSelect from "$lib/components/ui/settings/parts/organisation/membersTable/roleSelect.svelte";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";

export const membersTableColumns = (
  onRemove: (member: WorkspaceMemberDetails) => void,
): ColumnDef<QueryResultType<typeof queries.orgs.orgMembers>[number]>[] => [
  {
    accessorKey: "user",
    header: m.common_labels_user(),
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row.original.user?.firstName ?? "",
        lastName: row.original.user?.lastName ?? "",
        id: row.original.id,
        user: row.original.user ?? null,
      }),
  },
  {
    accessorKey: "email",
    header: m.common_forms_email(),
    cell: ({ row }) => row.original.user?.email,
  },
  {
    accessorKey: "role",
    header: m.common_labels_role(),
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original.role,
        id: row.original.id,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) => renderComponent(DataTableActions, { member: row.original, onRemove }),
  },
];
