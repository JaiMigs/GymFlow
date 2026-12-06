import { getAuditLogsAction } from "@/actions/audit";
import { AuditLogsView } from "@/components/admin/audit-logs-view";
import { AUDIT_ACTIONS, type AuditAction } from "@/types/contracts";

const PAGE_SIZE = 25;
const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_ACTIONS: ReadonlySet<string> = new Set(AUDIT_ACTIONS);

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const actionFilter: AuditAction | "ALL" =
    typeof sp.action === "string" && VALID_ACTIONS.has(sp.action)
      ? (sp.action as AuditAction)
      : "ALL";
  const fromYmd =
    typeof sp.from === "string" && YMD_REGEX.test(sp.from) ? sp.from : "";
  const toYmd =
    typeof sp.to === "string" && YMD_REGEX.test(sp.to) ? sp.to : "";
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const res = await getAuditLogsAction({
    action: actionFilter,
    fromYmd: fromYmd || undefined,
    toYmd: toYmd || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <AuditLogsView
      key={`${actionFilter}-${fromYmd}-${toYmd}-${page}`}
      items={res.ok ? res.data.items : []}
      total={res.ok ? res.data.total : 0}
      actionFilter={actionFilter}
      fromYmd={fromYmd}
      toYmd={toYmd}
      page={page}
      pageSize={PAGE_SIZE}
    />
  );
}
