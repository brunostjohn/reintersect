export interface DmUnreadRow {
  readonly id: string;
  readonly fromMemberId: string;
}

interface FirstUnreadOptions {
  readonly rows: ReadonlyArray<DmUnreadRow>;
  readonly unread: number;
  readonly partnerId: string;
}

export const firstUnreadMessageId = ({ rows, unread, partnerId }: FirstUnreadOptions) => {
  if (unread <= 0) return null;

  const row = rows[Math.max(0, rows.length - unread)];

  return row?.fromMemberId === partnerId ? row.id : null;
};
