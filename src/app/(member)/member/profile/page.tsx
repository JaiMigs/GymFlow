import { getMemberPortalHomeAction } from "@/actions/portal";
import { MemberProfileClient } from "@/components/member/member-profile-client";
import { Card, CardContent } from "@/components/ui/card";

export default async function MemberProfilePage() {
  const res = await getMemberPortalHomeAction();

  if (!res.ok) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-red-700">
          {res.error}
        </CardContent>
      </Card>
    );
  }

  return <MemberProfileClient member={res.data.member} />;
}
