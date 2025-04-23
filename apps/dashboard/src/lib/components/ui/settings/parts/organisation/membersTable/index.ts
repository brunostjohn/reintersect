import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import type { InferOutput } from "$lib/backendClient";
import UserRow from "./userRow.svelte";

type WorkspaceMembers = InferOutput["workspace"]["members"]["get"];

export const membersTableColumns: ColumnDef<WorkspaceMembers[number]>[] = [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row.original.user.firstName!,
        lastName: row.original.user.lastName!,
        image: row.original.user.imageUrl ?? undefined,
      }),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row.original.user.email,
  },
];

export { default as MembersTable } from "./dataTable.svelte";
