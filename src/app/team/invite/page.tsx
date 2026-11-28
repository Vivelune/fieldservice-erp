"use client";

import { useActionState, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  LoaderCircle,
  MailPlus,
  ShieldCheck,
  UserPlus,
} from "lucide-react";

import {
  createInvitationAction,
  type InvitationState,
} from "./actions";

const initialInvitationState: InvitationState = {
  error: "",
  invitationUrl: "",
};

export default function InviteTechnicianPage() {
  const [state, formAction, pending] = useActionState(
    createInvitationAction,
    initialInvitationState,
  );

  const [copied, setCopied] = useState(false);

  async function copyInvitation() {
    if (!state.invitationUrl) return;

    try {
      await navigator.clipboard.writeText(state.invitationUrl);
      setCopied(true);

      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#080D18] px-4 py-12 text-white">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-400/20 bg-blue-500/10">
            <UserPlus className="h-7 w-7 text-blue-400" />
          </div>

          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.25em] text-blue-400">
            Team management
          </p>

          <h1 className="text-3xl font-bold tracking-tight">
            Invite a technician
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-400">
            Invite a technician to join your company&apos;s workspace.
            They will receive the TECHNICIAN role.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101827] p-6 shadow-2xl shadow-black/20 sm:p-8">
          <div className="mb-7 flex items-start gap-3 rounded-xl border border-emerald-400/10 bg-emerald-500/5 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />

            <div>
              <p className="text-sm font-semibold text-slate-200">
                Owner authorization
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-400">
                Only company owners can invite new technicians.
                All invitations are securely linked to your company.
              </p>
            </div>
          </div>

          <form action={formAction} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-slate-200"
              >
                Technician&apos;s email address
              </label>

              <input
                id="email"
                name="email"
                type="email"
                required
                maxLength={255}
                placeholder="technician@example.com"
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
                  Generating invitation...
                </>
              ) : (
                <>
                  Generate invitation
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {state.invitationUrl && (
            <div className="mt-7 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-5">
              <div className="mb-4 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />

                <h2 className="text-sm font-semibold text-emerald-300">
                  Invitation created successfully
                </h2>
              </div>

              <p className="mb-3 text-xs leading-5 text-slate-400">
                Share this link with the technician. It expires after
                seven days.
              </p>

              <div className="break-all rounded-lg border border-white/10 bg-[#080D18] p-3 text-xs leading-6 text-slate-300">
                {state.invitationUrl}
              </div>

              <button
                type="button"
                onClick={copyInvitation}
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-500/10 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Copied successfully
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy invitation link
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
          <MailPlus className="h-4 w-4" />
          Email delivery will be integrated in a later phase.
        </div>
      </div>
    </main>
  );
}