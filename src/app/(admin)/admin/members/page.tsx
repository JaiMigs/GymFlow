import { getMembersAction } from "@/actions/members";
import { getPlansAction } from "@/actions/plans";
import {
  MembersDirectory,
  type MemberStatusFilter,
} from "@/components/admin/members-directory";

const VALID_STATUSES: ReadonlySet<MemberStatusFilter> = new Set([
  "ALL",
  "ACTIVE",
  "EXPIRING_SOON",
  "EXPIRED",
  "FROZEN",
  "INACTIVE",
]);

const PAGE_SIZE = 20;

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const search = typeof sp.search === "string" ? sp.search.trim() : "";
  const rawStatus = typeof sp.status === "string" ? sp.status.toUpperCase() : "ALL";
  const status: MemberStatusFilter = VALID_STATUSES.has(
    rawStatus as MemberStatusFilter
  )
    ? (rawStatus as MemberStatusFilter)
    : "ALL";
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [membersRes, plansRes] = await Promise.all([
    getMembersAction({ search, status, page, pageSize: PAGE_SIZE }),
    getPlansAction({ planType: "MEMBERSHIP", activeOnly: true }),
  ]);

  return (
    <MembersDirectory
      key={`${search}-${status}-${page}`}
      initialItems={membersRes.ok ? membersRes.data.items : []}
      initialTotal={membersRes.ok ? membersRes.data.total : 0}
      initialSearch={search}
      initialStatus={status}
      initialPage={page}
      pageSize={PAGE_SIZE}
      membershipPlans={plansRes.ok ? plansRes.data : []}
    />
  );
}
