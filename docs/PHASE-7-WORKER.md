# Phase 7 — Invoice PDF Worker

## Architecture

The Next.js application may run on Vercel. Vercel functions are request-scoped and must not run a long-lived worker process.

The PDF worker is a separate Node.js service. Deploy it to Railway, Render, Fly.io, or another always-on worker platform.

Invoice creation writes an `invoice.created` outbox event inside the same database transaction.

The worker polls the authenticated internal claim API.

The application claims events tenant-by-tenant using `FOR UPDATE SKIP LOCKED`, changes the event to `PROCESSING`, and sets a two-minute lease.

The worker adds a BullMQ job whose ID is derived from the outbox event ID, then acknowledges the event.

If queue insertion or acknowledgment fails, the event is retried with exponential backoff. Expired leases are reclaimable.

The app role needs column-level `SELECT` on `tenants.id` for tenant enumeration. The corresponding migration does not grant access to tenant names or other registry fields.

BullMQ PDF jobs use retries with exponential backoff.

The worker renders HTML with Playwright, uploads the PDF to private Supabase Storage, and reports completion to the application.

The invoice is marked `GENERATING`, `GENERATED`, or `FAILED`.

At-least-once delivery is expected. Stable queue IDs and object keys make reprocessing safe.

## Supabase Storage

Invoice PDFs are stored in a private Supabase Storage bucket.

Bucket name:

`invoice-pdfs`

The bucket must be created in the Supabase dashboard before PDF uploads are tested.

Do not make this bucket public.

The worker and application use the Supabase JavaScript SDK to upload PDFs and create signed download URLs.

### Application environment variables

The Next.js application requires:

```env
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

Use the same Supabase project URL already configured for the application.

### Worker environment variables

The worker requires:

```env
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

`SUPABASE_URL` must contain the same project URL as the application's `NEXT_PUBLIC_SUPABASE_URL`.

`SUPABASE_SECRET_KEY` must be the server-side Supabase secret key.

Never expose this key in browser code, client-side environment variables, screenshots, public repositories, or committed files.

Keep actual environment values in local environment files or the hosting platform's secure environment-variable settings.

Do not commit `.env` or `.env.local` files.

## Local Development

1. Start Docker Desktop.
2. Start Redis from the project root:

   `docker compose up -d redis`

3. Install workspace dependencies from the project root if they have not already been installed:

   `pnpm install`

4. Start the Next.js application from the project root:

   `pnpm dev`

5. Open another terminal.
6. Copy `worker/.env.example` to `worker/.env` if you have not already created it.
7. Set the worker environment variables.
8. Change into the worker directory:

   `cd worker`

9. Install the Playwright Chromium browser if it is not already installed:

   `pnpm exec playwright install chromium`

10. Start the worker:

   `pnpm dev`

The application and worker must use the same Redis instance and compatible environment configuration.

## Redis

Local Redis:

`redis://127.0.0.1:6379`

Production Redis:

Use an Upstash Redis connection URL with TLS (`rediss://`) in production.

Set the same `REDIS_URL` for the application and worker.

## Worker Environment Variables

The worker uses the following environment variables:

- `REDIS_URL`
- `APP_URL`
- `INTERNAL_WORKER_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

### Environment variable descriptions

| Variable | Purpose |
|---|---|
| `REDIS_URL` | Redis connection used by BullMQ. |
| `APP_URL` | Base URL of the Next.js application. |
| `INTERNAL_WORKER_SECRET` | Secret used to authenticate worker requests to internal application endpoints. |
| `SUPABASE_URL` | Supabase project URL used by the worker. |
| `SUPABASE_SECRET_KEY` | Server-side key used by the worker to access private Supabase Storage. |

The `INTERNAL_WORKER_SECRET` must match the value configured in the application.

Keep all secrets private.

## PDF Object Keys and Downloads

PDF keys are tenant-scoped and stable:

`{tenantId}/invoices/{invoiceId}/invoice.pdf`

Uploads overwrite this key to make retries idempotent.

The application stores the key on the invoice and issues a five-minute signed download URL only after checking the active tenant's access.

The Supabase Storage bucket remains private. Users must not receive unrestricted access to invoice PDFs.

The worker must not accept arbitrary storage keys from untrusted requests. It should use the tenant and invoice identifiers supplied through the authenticated internal workflow.

## Production Deployment

Build and run the standalone worker from the `worker` directory.

The supplied Dockerfile uses the Playwright base image and runs the compiled Node process.

Configure all worker environment variables in the hosting platform.

Configure the following values securely:

- `REDIS_URL`
- `APP_URL`
- `INTERNAL_WORKER_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

The production worker must connect to the same Redis instance and Supabase project used by the application.

Do not deploy the worker as a Next.js API route.

## Email Scope

Invoice-ready email delivery is cut from Phase 7.

After storing a PDF, the worker reports that the invoice PDF is ready.

Email provider integration and payment links can be added in a later phase.