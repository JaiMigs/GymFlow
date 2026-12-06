import { getPlansAction } from "@/actions/plans";
import { PlansManager } from "@/components/admin/plans-manager";

export default async function AdminPlansPage() {
  const res = await getPlansAction();

  return <PlansManager initialPlans={res.ok ? res.data : []} />;
}
