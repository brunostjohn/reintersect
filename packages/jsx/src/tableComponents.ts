import type { TableCellProps, TableProps } from "./embedTypes";
import { node } from "./component";

/**
 * Creates a table containing only {@link TableRow} children.
 *
 * @remarks Tables hold at most 200 rows, and each row spans at most 20 columns.
 *
 * @example
 * ```tsx
 * <Table>
 *   <TableRow>
 *     <TableHeader>Owner</TableHeader>
 *     <TableHeader>Status</TableHeader>
 *   </TableRow>
 *   <TableRow>
 *     <TableCell>Ada</TableCell>
 *     <TableCell align="center">Done</TableCell>
 *   </TableRow>
 * </Table>
 * ```
 */
export const Table = (props: TableProps) => node("table", props);

/** Creates a table row containing only {@link TableHeader} and {@link TableCell} children. */
export const TableRow = (props: TableProps) => node("tableRow", props);

/**
 * Creates a header cell.
 *
 * @remarks Inline content is grouped into paragraphs unless strict rendering is enabled.
 */
export const TableHeader = (props: TableCellProps) => node("tableHeader", props);

/**
 * Creates a body cell.
 *
 * @remarks Inline content is grouped into paragraphs unless strict rendering is enabled.
 */
export const TableCell = (props: TableCellProps) => node("tableCell", props);
