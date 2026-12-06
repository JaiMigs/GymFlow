import { getPlansAction } from "@/actions/plans";
import { getAdminDashboardAction } from "@/actions/reports";
import { CheckInStation } from "@/components/admin/check-in-station";

export default async function AdminCheckInPage() {
  const [dashboardRes, plansRes] = await Promise.all([
    getAdminDashboardAction(),
    getPlansAction({ planType: "MEMBERSHIP", activeOnly: true }),
  ]);

  return (
    <CheckInStation
      initialRecentCheckIns={
        dashboardRes.ok ? dashboardRes.data.recentCheckIns : []
      }
      membershipPlans={plansRes.ok ? plansRes.data : []}
    />
  );
}
