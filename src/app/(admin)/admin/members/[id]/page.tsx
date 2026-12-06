import { notFound } from "next/navigation";

import { getMemberByIdAction } from "@/actions/members";
import { getPlansAction } from "@/actions/plans";
import { getGymSettingsAction } from "@/actions/settings";
import { MemberDetailView } from "@/components/admin/member-detail-view";

export default async function AdminMemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [memberRes, plansRes, settingsRes] = await Promise.all([
    getMemberByIdAction(id),
    getPlansAction({ planType: "MEMBERSHIP", activeOnly: true }),
    getGymSettingsAction(),
  ]);

  if (!memberRes.ok) {
    notFound();
  }

  return (
    <MemberDetailView
      member={memberRes.data.member}
      attendance={memberRes.data.attendance}
      payments={memberRes.data.payments}
      membershipPlans={plansRes.ok ? plansRes.data : []}
      gymName={settingsRes.ok ? settingsRes.data.gymName : "GymFlow Fitness"}
    />
  );
}
