import { getMembersAction } from "@/actions/members";
import { getPlansAction } from "@/actions/plans";
import { getAdminDashboardAction } from "@/actions/reports";
import { AdminDashboardView } from "@/components/admin/admin-dashboard-view";

export default async function AdminDashboardPage() {
  const [dashboardRes, expiringRes, plansRes] = await Promise.all([
    getAdminDashboardAction(),
    getMembersAction({ status: "EXPIRING_SOON", page: 1, pageSize: 8 }),
    getPlansAction({ activeOnly: true }),
  ]);

  const walkInPlans = plansRes.ok
    ? plansRes.data.filter((p) => p.planType === "WALK_IN")
    : [];
  const membershipPlans = plansRes.ok
    ? plansRes.data.filter((p) => p.planType === "MEMBERSHIP")
    : [];

  return (
    <AdminDashboardView
      dashboard={dashboardRes.ok ? dashboardRes.data : null}
      expiringMembers={expiringRes.ok ? expiringRes.data.items : []}
      walkInPlans={walkInPlans}
      membershipPlans={membershipPlans}
      errorMessage={!dashboardRes.ok ? dashboardRes.error : null}
    />
  );
}
