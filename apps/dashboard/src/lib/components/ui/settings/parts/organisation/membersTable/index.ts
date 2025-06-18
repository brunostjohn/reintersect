import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import type { InferOutput } from "$lib/backendClient";
import UserRow from "./userRow.svelte";
import DataTableActions from "./dataTableActions.svelte";
import RoleSelect from "./roleSelect.svelte";

type WorkspaceMembers = InferOutput["workspace"]["members"]["get"];

export const membersTableColumns: ColumnDef<WorkspaceMembers["members"][number]>[] = [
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
        id: row.original.id,
      }),
  },
  {
    id: "actions",
    cell: ({
      row: {
        original: { id },
      },
    }) => renderComponent(DataTableActions, { id }),
  },
];

export { default as MembersTable } from "./dataTable.svelte";
