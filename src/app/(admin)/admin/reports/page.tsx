import {
  getAttendanceReportAction,
  getIncomeReportAction,
  getMembershipReportAction,
} from "@/actions/reports";
import { getGymSettingsAction } from "@/actions/settings";
import { ReportsView } from "@/components/admin/reports-view";
import { getManilaToday } from "@/lib/date";

export default async function AdminReportsPage() {
  const todayPht = getManilaToday();
  const monthStartYmd = `${todayPht.slice(0, 8)}01`;

  const [settingsRes, incomeRes, attendanceRes, membershipRes] =
    await Promise.all([
      getGymSettingsAction(),
      getIncomeReportAction({ fromYmd: monthStartYmd, toYmd: todayPht }),
      getAttendanceReportAction({ fromYmd: monthStartYmd, toYmd: todayPht }),
      getMembershipReportAction({
        fromYmd: monthStartYmd,
        toYmd: todayPht,
        category: "ALL",
      }),
    ]);

  return (
    <ReportsView
      todayPht={todayPht}
      gymName={settingsRes.ok ? settingsRes.data.gymName : "GymFlow Fitness"}
      initialFromYmd={monthStartYmd}
      initialToYmd={todayPht}
      initialIncome={incomeRes.ok ? incomeRes.data : null}
      initialAttendance={attendanceRes.ok ? attendanceRes.data : null}
      initialMemberships={membershipRes.ok ? membershipRes.data : null}
    />
  );
}
