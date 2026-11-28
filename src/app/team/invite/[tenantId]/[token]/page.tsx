"use client";

import { useActionState } from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
  Users,
} from "lucide-react";

import {
  acceptInvitationAction,
  type AcceptInvitationState,
} from "./actions";

const initialState: AcceptInvitationState = {
  error: "",
  success: "",
};

function AcceptInvitationForm() {
  const params = useParams<{
    tenantId: string;
    token: string;
  }>();

  const [state, formAction, pending] = useActionState(
    acceptInvitationAction,
    initialState,
  );

  const returnTo =
    `/invite/${encodeURIComponent(params.tenantId)}/${encodeURIComponent(params.token)}`;

  const signInUrl = `/sign-in?returnTo=${encodeURIComponent(returnTo)}`;
  const signUpUrl = `/sign-up?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080D18] px-4 py-12 text-white">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10">
            <Users className="h-8 w-8 text-blue-400" />
          </div>

          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.25em] text-blue-400">
            Field Service ERP
          </p>

          <h1 className="text-3xl font-bold tracking-tight">
            Company invitation
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            You have been invited to join a field service company
            as a technician.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101827] p-6 shadow-2xl shadow-black/20 sm:p-8">
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-blue-400/10 bg-blue-500/5 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />

            <div>
              <p className="text-sm font-semibold text-slate-200">
                Secure team invitation
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-400">
                Your access will be assigned automatically.
                You cannot choose or change your company role through this link.
              </p>
            </div>
          </div>

          {state.success ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-5"
            >
              <CheckCircle2 className="mb-3 h-8 w-8 text-emerald-400" />

              <h2 className="font-semibold text-emerald-300">
                Invitation accepted!
              </h2>

              <p className="mt-2 text-sm leading-6 text-slate-300">
                {state.success}
              </p>

              <p className="mt-3 text-xs text-slate-400">
                Your company membership is now active.
              </p>

              <Link
                href="/"
                className="mt-5 flex h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold transition hover:bg-blue-500"
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 grid grid-cols-2 gap-3">
                <Link
                  href={signInUrl}
                  className="flex h-11 items-center justify-center rounded-lg border border-white/10 bg-white/5 px-3 text-sm font-semibold transition hover:bg-white/10"
                >
                  Sign in
                </Link>

                <Link
                  href={signUpUrl}
                  className="flex h-11 items-center justify-center rounded-lg bg-blue-600 px-3 text-sm font-semibold transition hover:bg-blue-500"
                >
                  Create account
                </Link>
              </div>

              <div className="mb-6 border-t border-white/10" />

              <h2 className="mb-2 text-lg font-semibold">
                Already signed in?
              </h2>

              <p className="mb-5 text-sm leading-6 text-slate-400">
                Accept the invitation using the account whose email
                address received this invitation.
              </p>

              {state.error && (
                <div
                  role="alert"
                  className="mb-5 rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-300"
                >
                  {state.error}
                </div>
              )}

              <form action={formAction}>
                <input
                  type="hidden"
                  name="tenantId"
                  value={params.tenantId}
                />

                <input
                  type="hidden"
                  name="token"
                  value={params.token}
                />

                <button
                  type="submit"
                  disabled={pending}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pending ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Accepting invitation...
                    </>
                  ) : (
                    <>
                      Accept invitation
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-slate-600">
          Secure access to your field service business.
        </p>
      </div>
    </main>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={null}>
      <AcceptInvitationForm />
    </Suspense>
  );
}