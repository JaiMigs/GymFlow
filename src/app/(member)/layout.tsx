import { redirect } from "next/navigation";

import { getNotificationsAction } from "@/actions/notifications";
import { getPublicGymInfoAction } from "@/actions/settings";
import { MemberShell } from "@/components/member/member-shell";
import { getVerifiedSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function MemberLayout({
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
  if (session.role !== "MEMBER" || !session.gymId) {
    redirect("/admin");
  }

  const [gymInfoRes, notifRes] = await Promise.all([
    getPublicGymInfoAction(),
    getNotificationsAction(5),
  ]);

  const gymName = gymInfoRes.ok ? gymInfoRes.data.gymName : "GymFlow Fitness";
  const unreadCount = notifRes.ok ? notifRes.data.unreadCount : 0;

  return (
    <MemberShell
      gymName={gymName}
      gymId={session.gymId}
      unreadCount={unreadCount}
    >
      {children}
    </MemberShell>
  );
}
