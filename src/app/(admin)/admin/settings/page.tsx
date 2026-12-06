import { getGymSettingsAction } from "@/actions/settings";
import { SettingsView } from "@/components/admin/settings-view";
import type { GymSettingsDTO } from "@/types/contracts";

const FALLBACK_SETTINGS: GymSettingsDTO = {
  gymName: "GymFlow Fitness",
  gymAddress: "",
  gymContact: "",
  expiringSoonDays: 5,
  checkinCooldownMinutes: 10,
};

export default async function AdminSettingsPage() {
  const res = await getGymSettingsAction();

  return (
    <SettingsView
      initialSettings={res.ok ? res.data : FALLBACK_SETTINGS}
    />
  );
}
