"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Users,
} from "lucide-react";

import {
  acceptInvitationAction,
  type AcceptInvitationState,
} from "./actions";

type Props = {
  tenantId: string;
  token: string;
};

const initialState: AcceptInvitationState = {
  error: "",
  success: "",
};

export default function AcceptInvitationForm({
  tenantId,
  token,
}: Props) {
  const invitationPath = `/invite/${tenantId}/${token}`;

  const signInUrl = `/sign-in?returnTo=${encodeURIComponent(
    invitationPath,
  )}`;

  const signUpUrl = `/sign-up?returnTo=${encodeURIComponent(
    invitationPath,
  )}`;

  const [state, formAction, isPending] = useActionState(
    acceptInvitationAction,
    initialState,
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080D19] px-5 py-12 text-white">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10">
            <Users className="h-8 w-8 text-blue-400" />
          </div>

          <h1 className="text-2xl font-bold tracking-tight">
            Field Service ERP
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Company team invitation
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111827] p-7 shadow-2xl">
          {state.success ? (
            <div className="py-5 text-center">
              <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10">
                <CheckCircle2 className="h-9 w-9 text-emerald-400" />
              </div>

              <h2 className="text-xl font-semibold">
                Invitation Accepted!
              </h2>

              <p className="mt-3 text-sm leading-6 text-emerald-300">
                {state.success}
              </p>

              <Link
                href="/"
                className="mt-7 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold transition hover:bg-blue-500"
              >
                Continue to application
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center">
                <div className="mb-5 flex items-center justify-center gap-2 text-sm font-medium text-blue-400">
                  <ShieldCheck className="h-4 w-4" />
                  Secure team invitation
                </div>

                <h2 className="text-xl font-semibold">
                  You&apos;ve been invited!
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-400">
                  You have received an invitation to join a
                  company on Field Service ERP.
                </p>
              </div>

              {state.error && (
                <div
                  role="alert"
                  className="mt-6 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm leading-6 text-red-300"
                >
                  {state.error}
                </div>
              )}

              <form action={formAction} className="mt-7 space-y-4">
                <input
                  type="hidden"
                  name="tenantId"
                  value={tenantId}
                />

                <input
                  type="hidden"
                  name="token"
                  value={token}
                />

                <button
                  type="submit"
                  disabled={isPending}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPending
                    ? "Accepting invitation..."
                    : "Accept invitation"}

                  {!isPending && (
                    <ArrowRight className="h-4 w-4" />
                  )}
                </button>
              </form>

              <div className="mt-7 border-t border-white/10 pt-6 text-center">
                <p className="text-sm text-slate-400">
                  Don&apos;t have an account?
                </p>

                <Link
                  href={signUpUrl}
                  className="mt-2 inline-block text-sm font-semibold text-blue-400 hover:text-blue-300"
                >
                  Create your account
                </Link>

                <p className="mt-5 text-sm text-slate-400">
                  Already registered?
                </p>

                <Link
                  href={signInUrl}
                  className="mt-2 inline-block text-sm font-semibold text-blue-400 hover:text-blue-300"
                >
                  Sign in to your account
                </Link>
              </div>
            </>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          Secure access powered by Field Service ERP.
        </p>
      </div>
    </main>
  );
}