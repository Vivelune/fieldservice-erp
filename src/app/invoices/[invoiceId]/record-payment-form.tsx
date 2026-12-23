"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { recordPaymentAction } from "../actions";

type Props = {
  invoiceId: string;
  currency: string;
};

function parseAmountCents(value: string): number | null {
  const match = value.trim().match(/^(\d+)(?:\.(\d{0,2}))?$/);

  if (!match) {
    return null;
  }

  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0") || "0");

  if (!Number.isSafeInteger(whole)) {
    return null;
  }

  return whole * 100 + fraction;
}

export default function RecordPaymentForm({
  invoiceId,
  currency,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState("");
  const [provider, setProvider] = useState<
    "CASH" | "BANK_TRANSFER" | "OTHER"
  >("CASH");
  const [reference, setReference] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    const amountCents = parseAmountCents(amount);

    if (amountCents === null || amountCents <= 0) {
      setError("Enter a valid positive payment amount.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await recordPaymentAction({
          invoiceId,
          amountCents,
          currency,
          provider,
          providerReference: reference.trim() || null,
        });

        setMessage(
          `Payment recorded. Remaining balance: ${(
            Number(result.outstandingBalanceCents) / 100
          ).toFixed(2)} ${currency}.`,
        );
        setAmount("");
        setReference("");
        router.refresh();
      } catch (submissionError) {
        setError(
          submissionError instanceof Error
            ? submissionError.message
            : "Unable to record payment.",
        );
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Record payment</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Record an internal payment received outside the online payment
          provider.
        </p>
      </div>

      <label className="block space-y-2 text-sm">
        <span className="font-medium">
          Amount ({currency})
        </span>
        <input
          type="number"
          min="0.01"
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          required
          disabled={isPending}
          className="w-full rounded-lg border bg-background px-3 py-2"
        />
      </label>

      <label className="block space-y-2 text-sm">
        <span className="font-medium">Method</span>
        <select
          value={provider}
          onChange={(event) =>
            setProvider(
              event.target.value as
                | "CASH"
                | "BANK_TRANSFER"
                | "OTHER",
            )
          }
          disabled={isPending}
          className="w-full rounded-lg border bg-background px-3 py-2"
        >
          <option value="CASH">CASH</option>
          <option value="BANK_TRANSFER">BANK_TRANSFER</option>
          <option value="OTHER">OTHER</option>
        </select>
      </label>

      <label className="block space-y-2 text-sm">
        <span className="font-medium">Reference (optional)</span>
        <input
          type="text"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          maxLength={255}
          disabled={isPending}
          className="w-full rounded-lg border bg-background px-3 py-2"
        />
      </label>

      {message && (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg bg-primary px-5 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {isPending ? "Recording..." : "Record payment"}
      </button>
    </form>
  );
}
