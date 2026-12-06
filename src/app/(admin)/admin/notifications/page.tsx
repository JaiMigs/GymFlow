import { getNotificationsAction } from "@/actions/notifications";
import { NotificationsView } from "@/components/admin/notifications-view";

export default async function AdminNotificationsPage() {
  const res = await getNotificationsAction(100);

  return (
    <NotificationsView
      items={res.ok ? res.data.items : []}
      unreadCount={res.ok ? res.data.unreadCount : 0}
    />
  );
}
