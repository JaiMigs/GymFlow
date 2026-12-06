import { getPaymentsAction } from "@/actions/payments";
import { PaymentsLedger } from "@/components/admin/payments-ledger";
import type { PaymentStatus, PaymentType } from "@/types/contracts";

const PAGE_SIZE = 25;
const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    type?: string;
    status?: string;
    search?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const fromYmd =
    typeof sp.from === "string" && YMD_REGEX.test(sp.from) ? sp.from : "";
  const toYmd =
    typeof sp.to === "string" && YMD_REGEX.test(sp.to) ? sp.to : "";
  const paymentType: PaymentType | "ALL" =
    sp.type === "MEMBERSHIP" || sp.type === "WALK_IN" ? sp.type : "ALL";
  const status: PaymentStatus | "ALL" =
    sp.status === "PAID" || sp.status === "VOIDED" ? sp.status : "ALL";
  const search = typeof sp.search === "string" ? sp.search.trim() : "";
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const res = await getPaymentsAction({
    fromYmd: fromYmd || undefined,
    toYmd: toYmd || undefined,
    paymentType,
    status,
    search: search || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <PaymentsLedger
      key={`${fromYmd}-${toYmd}-${paymentType}-${status}-${search}-${page}`}
      items={res.ok ? res.data.items : []}
      total={res.ok ? res.data.total : 0}
      fromYmd={fromYmd}
      toYmd={toYmd}
      paymentType={paymentType}
      status={status}
      search={search}
      page={page}
      pageSize={PAGE_SIZE}
    />
  );
}
