import { redirect } from "next/navigation";

import { getNotificationsAction } from "@/actions/notifications";
import { getGymSettingsAction } from "@/actions/settings";
import { AdminShell } from "@/components/admin/admin-shell";
import { getVerifiedSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedSession();
  if (!session) {
    redirect("/login");
  }
  if (session.mustChangePassword) {
    redirect("/change-password");
  }
  if (session.role !== "SUPER_ADMIN") {
    redirect("/member");
  }

  let gymName = "GymFlow Fitness";
  let unreadCount = 0;

  try {
    const [settingsRes, notifRes] = await Promise.all([
      getGymSettingsAction(),
      getNotificationsAction(10),
    ]);

    if (settingsRes.ok) {
      gymName = settingsRes.data.gymName;
    }
    if (notifRes.ok) {
      unreadCount = notifRes.data.unreadCount;
    }
  } catch {
    // Safe fallback if DB is temporarily unreachable or unconfigured
  }

  return (
    <AdminShell
      gymName={gymName}
      unreadCount={unreadCount}
      username={session.username}
    >
      {children}
    </AdminShell>
  );
}
