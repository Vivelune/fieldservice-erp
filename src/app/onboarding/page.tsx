"use client";

import { Suspense } from "react";
import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";

import {
  createCompanyAction,
  type OnboardingState,
} from "./actions";

const initialState: OnboardingState = {
  error: "",
};

function OnboardingPageContent() {
  const [state, formAction, pending] = useActionState(
    createCompanyAction,
    initialState,
  );

  const searchParams = useSearchParams();
  const created = searchParams.get("created") === "1";

  if (created) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080D18] px-4 py-10 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101827] p-8 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10">
            <CheckCircle2 className="h-9 w-9 text-emerald-400" />
          </div>

          <h1 className="text-2xl font-bold">
            Company created successfully!
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            Your company workspace is ready. You have been assigned the
            OWNER role.
          </p>

          <p className="mt-6 text-xs text-slate-500">
            Your dashboard will become available as we complete the
            remaining onboarding stages.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080D18] px-4 py-10 text-white">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10">
            <Building2 className="h-7 w-7 text-blue-400" />
          </div>

          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.25em] text-blue-400">
            Field Service ERP
          </p>

          <h1 className="text-3xl font-bold tracking-tight">
            Set up your company
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            Create your company workspace to begin managing customers,
            jobs, technicians and invoices.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101827] p-6 shadow-2xl shadow-black/20 sm:p-8">
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-blue-400/10 bg-blue-500/5 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />

            <div>
              <p className="text-sm font-semibold text-slate-200">
                Company ownership
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-400">
                The account creating this company will automatically
                receive the OWNER role.
              </p>
            </div>
          </div>

          <form action={formAction} className="space-y-5">
            <div>
              <label
                htmlFor="companyName"
                className="mb-2 block text-sm font-medium text-slate-200"
              >
                Company name
              </label>

              <input
                id="companyName"
                name="companyName"
                type="text"
                required
                minLength={2}
                maxLength={100}
                placeholder="e.g. Northstar Field Services"
                className="h-12 w-full rounded-lg border border-white/10 bg-[#080D18] px-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {state.error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                {state.error}
              </div>
            )}

            <button
              type="submit"
              disabled={pending}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Creating company...
                </>
              ) : (
                <>
                  Create company
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-white/10 pt-5 text-center">
            <Link
              href="/sign-out"
              className="text-xs text-slate-500 transition hover:text-slate-300"
            >
              Return to sign-in
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#080D18] text-sm text-slate-400">
          Loading onboarding...
        </main>
      }
    >
      <OnboardingPageContent />
    </Suspense>
  );
}