import { getPaymentsAction } from "@/actions/payments";
import { getPlansAction } from "@/actions/plans";
import { getWalkInsAction } from "@/actions/walkins";
import { WalkInsView } from "@/components/admin/walk-ins-view";
import { getManilaToday } from "@/lib/date";

const PAGE_SIZE = 20;
const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export default async function AdminWalkInsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const fromYmd =
    typeof sp.from === "string" && YMD_REGEX.test(sp.from) ? sp.from : "";
  const toYmd =
    typeof sp.to === "string" && YMD_REGEX.test(sp.to) ? sp.to : "";
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const todayPht = getManilaToday();

  const [plansRes, historyRes, todayWalkInsRes, todayPaidWalkInPaymentsRes] =
    await Promise.all([
      getPlansAction({ planType: "WALK_IN", activeOnly: true }),
      getWalkInsAction({
        fromYmd: fromYmd || undefined,
        toYmd: toYmd || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
      getWalkInsAction({
        fromYmd: todayPht,
        toYmd: todayPht,
        page: 1,
        pageSize: 1,
      }),
      getPaymentsAction({
        fromYmd: todayPht,
        toYmd: todayPht,
        paymentType: "WALK_IN",
        status: "PAID",
        page: 1,
        pageSize: 100,
      }),
    ]);

  const todayCashSum = todayPaidWalkInPaymentsRes.ok
    ? todayPaidWalkInPaymentsRes.data.items.reduce(
        (sum, item) => sum + Number(item.amount),
        0
      )
    : 0;

  return (
    <WalkInsView
      key={`${fromYmd}-${toYmd}-${page}`}
      walkInPlans={plansRes.ok ? plansRes.data : []}
      todayWalkInCount={todayWalkInsRes.ok ? todayWalkInsRes.data.total : 0}
      todayWalkInCash={todayCashSum.toFixed(2)}
      items={historyRes.ok ? historyRes.data.items : []}
      total={historyRes.ok ? historyRes.data.total : 0}
      fromYmd={fromYmd}
      toYmd={toYmd}
      page={page}
      pageSize={PAGE_SIZE}
    />
  );
}
