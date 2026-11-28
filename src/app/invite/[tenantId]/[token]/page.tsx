import { Suspense } from "react";

import AcceptInvitationForm from "./accept-invitation-form";

type PageProps = {
  params: Promise<{
    tenantId: string;
    token: string;
  }>;
};

async function InvitationContent({ params }: PageProps) {
  const { tenantId, token } = await params;

  return (
    <AcceptInvitationForm
      tenantId={tenantId}
      token={token}
    />
  );
}

function InvitationLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080D19] px-5 text-white">
      <div className="text-center">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-blue-400 border-t-transparent" />

        <p className="text-sm text-slate-400">
          Loading your invitation...
        </p>
      </div>
    </main>
  );
}

export default function AcceptInvitationPage({
  params,
}: PageProps) {
  return (
    <Suspense fallback={<InvitationLoading />}>
      <InvitationContent params={params} />
    </Suspense>
  );
}