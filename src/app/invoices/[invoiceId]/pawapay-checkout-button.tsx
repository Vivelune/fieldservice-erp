"use client";

import { useState, useTransition } from "react";

import { initiatePawaPayCheckoutAction } from "../actions";

export default function PawaPayCheckoutButton({
  invoiceId,
  currency,
}: {
  invoiceId: string;
  currency: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [countryCode, setCountryCode] = useState("SLE");
  const [error, setError] = useState("");

  function startCheckout() {
    setError("");

    startTransition(async () => {
      try {
        const result = await initiatePawaPayCheckoutAction({
          invoiceId,
          countryCode,
        });

        window.location.assign(result.redirectUrl);
      } catch (checkoutError) {
        setError(
          checkoutError instanceof Error
            ? checkoutError.message
            : "Unable to start PawaPay checkout.",
        );
      }
    });
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Online payment</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Start a PawaPay hosted checkout for this invoice.
        </p>
      </div>

      <label className="block space-y-2 text-sm">
        <span className="font-medium">PawaPay country code</span>
        <input
          type="text"
          value={countryCode}
          onChange={(event) =>
            setCountryCode(event.target.value.toUpperCase())
          }
          maxLength={3}
          pattern="[A-Z]{3}"
          required
          disabled={isPending}
          className="w-full rounded-lg border bg-background px-3 py-2"
        />
      </label>

      <p className="text-xs text-muted-foreground">
        Invoice currency: {currency}. PawaPay must support this currency in
        the selected country.
      </p>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={startCheckout}
        disabled={isPending}
        className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {isPending ? "Starting checkout..." : "Pay with PawaPay"}
      </button>
    </div>
  );
}
