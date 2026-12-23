# Phase 7 — Invoice Payment Architecture

## Manual payments

The application supports tenant-authorized manual payments through
`POST /api/payments`.

Supported providers:

- `CASH`
- `BANK_TRANSFER`
- `OTHER`

The server validates the invoice state, currency, outstanding balance and
`RECORD_PAYMENT` permission. Payment creation, invoice status update and the
`payment.recorded` outbox event run in the same tenant-scoped transaction.

Payment history is available through:

`GET /api/invoices/{invoiceId}/payments`

The invoice detail page uses this authenticated API to show payment records,
amount paid and outstanding balance.

## PawaPay checkout

PawaPay checkout initiation is server-only and uses the v2 checkout endpoint:

`POST /v2/checkouts`

The server:

1. Locks the tenant invoice row.
2. Calculates the current outstanding balance.
3. Creates or reuses a `PENDING` `PAWAPAY` payment record.
4. Generates a UUIDv4 `checkoutId`.
5. Sends the bearer-authenticated checkout request.
6. Stores the returned `redirectUrl`.

The checkout request fixes the invoice amount and currency. The customer is
redirected to PawaPay's hosted payment page. The existing pending payment
record is reused on retries, and PawaPay's `checkoutId` idempotency protects
duplicate initiation.

The browser never receives the PawaPay API token.

## PawaPay callbacks

PawaPay callbacks are received at:

`POST /api/payments/pawapay/webhook`

The route does not use application session authentication. It verifies the
PawaPay RFC-9421 signature before parsing or applying the callback.

Verification:

- Recomputes the SHA-512 `Content-Digest` from the raw request bytes.
- Uses the `sig-pp` entry from `Signature-Input`.
- Requires PawaPay's current `ecdsa-p256-sha256` algorithm.
- Checks `expires`.
- Rebuilds the signature base from the configured callback URL.
- Retrieves PawaPay public keys from `/v2/public-key/http`.
- Verifies the DER-encoded signature with the key named by `keyid`.

The callback route intentionally does not accept a generic HMAC signature.
PawaPay's documented verification mechanism is RFC-9421 with PawaPay public
keys.

The callback handler:

- Uses `clientReferenceId` to resolve the tenant and invoice.
- Matches the payment by tenant, invoice and checkout ID.
- Validates amount and currency before accepting a completion.
- Registers and claims a provider webhook event for idempotency.
- Applies payment status changes atomically with invoice status recalculation.
- Handles duplicate and already-processed callbacks without creating another
  payment.

PawaPay callbacks are asynchronous. A callback can be retried by PawaPay, and
the application should also poll checkout status when callbacks are unavailable.

## Required environment variables

Names only:

- `PAWAPAY_API_BASE_URL`
- `PAWAPAY_API_TOKEN`
- `PAWAPAY_CALLBACK_URL`
- `PAWAPAY_RETURN_URL`

The existing `APP_URL` is used for application links.

Use the sandbox base URL and sandbox API token for local testing. Configure
the exact callback URL in the PawaPay Dashboard. Never commit real token values.

## Local testing

1. Configure sandbox values in the application `.env`.
2. Start the Next.js application.
3. Create or issue a test invoice.
4. Open the invoice detail page.
5. Start a PawaPay checkout only when the invoice currency and selected country
   are supported by PawaPay.
6. Use PawaPay sandbox test numbers and the sandbox dashboard.
7. Verify callbacks through signed sandbox notifications or poll checkout status.

No live PawaPay request is made by the test suite. Tests mock checkout and
public-key HTTP responses.

## Remaining limitations

- A real PawaPay sandbox checkout and signed callback end-to-end test requires
  sandbox credentials and callback reachability.
- PawaPay public-key retrieval and callback verification require a working
  sandbox or production API token.
- The checkout UI requires a PawaPay country code. The server validates that
  the invoice currency matches the checkout request; PawaPay remains the
  authority on country/provider support.
- Real PostgreSQL concurrent-payment testing requires a separate test database
  with concurrent connections.
