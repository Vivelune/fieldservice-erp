import "server-only";

export interface InvoicePdfLineItem {
  id: string;
  type: "LABOR" | "MATERIAL" | "OTHER";
  description: string;
  quantity: number;
  unitPriceCents: string | null;
  laborMinutes: number | null;
  hourlyRateCents: string | null;
}

export interface InvoicePdfData {
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    currency: string;
    subtotalCents: string;
    taxRateBps: number;
    taxCents: string;
    totalCents: string;
    issuedAt: string | null;
    dueAt: string | null;
    createdAt: string;
  };
  company: {
    name: string;
  };
  customer: {
    name: string;
    email: string | null;
    phone: string | null;
    street: string;
    city: string;
    state: string | null;
    zipCode: string | null;
    country: string;
  };
  job: {
    id: string;
    title: string;
    description: string | null;
    completionNotes: string | null;
    completedAt: string | null;
  };
  lineItems: InvoicePdfLineItem[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatCents(cents: string, currency: string): string {
  const amount = BigInt(cents);
  const negative = amount < BigInt(0);
  const absolute = negative ? -amount : amount;

  const whole = absolute / BigInt(100);
  const fraction = (absolute % BigInt(100)).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${currency} ${whole.toLocaleString("en-US")}.${fraction}`;
}

function formatDate(value: string | null): string {
  if (!value) return "Not specified";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function calculateLineTotal(item: InvoicePdfLineItem): bigint {
  if (item.type === "LABOR") {
    const minutes = BigInt(item.laborMinutes ?? 0);
    const hourlyRate = BigInt(item.hourlyRateCents ?? "0");

    return (minutes * hourlyRate + BigInt(30)) / BigInt(60);
  }

  const quantity = BigInt(item.quantity);
  const unitPrice = BigInt(item.unitPriceCents ?? "0");

  return quantity * unitPrice;
}

function formatAddress(customer: InvoicePdfData["customer"]): string {
  return [
    customer.street,
    customer.city,
    customer.state,
    customer.zipCode,
    customer.country,
  ]
    .filter(Boolean)
    .map((part) => escapeHtml(part ?? ""))
    .join(", ");
}

function renderLineItems(
  items: InvoicePdfLineItem[],
  currency: string,
): string {
  return items
    .map((item) => {
      const description = escapeHtml(item.description);
      const amount = calculateLineTotal(item);

      const quantity =
        item.type === "LABOR"
          ? `${item.laborMinutes ?? 0} minutes`
          : item.quantity.toString();

      return `
        <tr>
          <td>
            <strong>${description}</strong>
            <span class="item-type">${escapeHtml(item.type)}</span>
          </td>
          <td class="quantity">${escapeHtml(quantity)}</td>
          <td class="amount">${formatCents(amount.toString(), currency)}</td>
        </tr>
      `;
    })
    .join("");
}

export function generateInvoiceHtml(data: InvoicePdfData): string {
  const { invoice, company, customer, job, lineItems } = data;

  const currency = escapeHtml(invoice.currency);

  const taxPercentage = (invoice.taxRateBps / 100).toFixed(2);

  const companyName = escapeHtml(company.name);
  const customerName = escapeHtml(customer.name);
  const jobTitle = escapeHtml(job.title);

  const customerAddress = formatAddress(customer);

  const email = customer.email
    ? escapeHtml(customer.email)
    : "Not provided";

  const phone = customer.phone
    ? escapeHtml(customer.phone)
    : "Not provided";

  const description = job.description
    ? escapeHtml(job.description)
    : "No job description provided.";

  const completionNotes = job.completionNotes
    ? escapeHtml(job.completionNotes)
    : "No completion notes provided.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />

  <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 40px;
      font-family: Arial, Helvetica, sans-serif;
      color: #1f2937;
      background: #ffffff;
      font-size: 13px;
      line-height: 1.5;
    }

    .invoice {
      max-width: 850px;
      margin: 0 auto;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 3px solid #172554;
      padding-bottom: 25px;
      margin-bottom: 30px;
    }

    .company-name {
      font-size: 25px;
      font-weight: 700;
      color: #172554;
    }

    .invoice-heading {
      text-align: right;
    }

    .invoice-heading h1 {
      margin: 0;
      font-size: 32px;
      color: #172554;
      letter-spacing: 2px;
    }

    .invoice-number {
      font-size: 14px;
      margin-top: 5px;
    }

    .status {
      display: inline-block;
      margin-top: 10px;
      padding: 5px 12px;
      background: #e0e7ff;
      color: #1e3a8a;
      border-radius: 4px;
      font-weight: 700;
    }

    .details {
      display: flex;
      justify-content: space-between;
      gap: 30px;
      margin-bottom: 35px;
    }

    .details-section {
      width: 50%;
    }

    .section-title {
      color: #64748b;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 10px;
    }

    .details-section strong {
      color: #111827;
      font-size: 15px;
    }

    .details-section p {
      margin: 4px 0;
    }

    .job-section {
      background: #f8fafc;
      padding: 18px;
      border-radius: 6px;
      margin-bottom: 30px;
    }

    .job-section h3 {
      margin: 0 0 8px;
      color: #172554;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 25px;
    }

    th {
      text-align: left;
      background: #172554;
      color: #ffffff;
      padding: 12px;
      font-size: 11px;
      text-transform: uppercase;
    }

    td {
      padding: 13px 12px;
      border-bottom: 1px solid #e5e7eb;
      vertical-align: top;
    }

    .item-type {
      display: block;
      color: #64748b;
      font-size: 10px;
      margin-top: 3px;
    }

    .quantity {
      width: 20%;
    }

    .amount {
      width: 25%;
      text-align: right;
      white-space: nowrap;
    }

    th:last-child {
      text-align: right;
    }

    .totals {
      width: 330px;
      margin-left: auto;
    }

    .total-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
      border-bottom: 1px solid #e5e7eb;
    }

    .grand-total {
      font-size: 18px;
      font-weight: 700;
      color: #172554;
      border-bottom: 3px solid #172554;
      padding-top: 14px;
      padding-bottom: 14px;
    }

    .notes {
      margin-top: 35px;
      padding: 18px;
      background: #f8fafc;
      border-radius: 6px;
    }

    .notes h3 {
      margin-top: 0;
      color: #172554;
    }

    .footer {
      margin-top: 50px;
      padding-top: 15px;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      color: #64748b;
      font-size: 11px;
    }

    @page {
      size: A4;
      margin: 15mm;
    }

    @media print {
      body {
        padding: 0;
      }

      .invoice {
        max-width: none;
      }

      tr, .job-section, .notes {
        break-inside: avoid;
      }
    }
  </style>
</head>

<body>
  <main class="invoice">

    <header class="header">
      <div>
        <div class="company-name">${companyName}</div>
        <p>Service Invoice</p>
      </div>

      <div class="invoice-heading">
        <h1>INVOICE</h1>
        <div class="invoice-number">
          ${escapeHtml(invoice.invoiceNumber)}
        </div>
        <div class="status">
          ${escapeHtml(invoice.status)}
        </div>
      </div>
    </header>

    <section class="details">
      <div class="details-section">
        <div class="section-title">Bill To</div>
        <strong>${customerName}</strong>
        <p>${customerAddress}</p>
        <p>Email: ${email}</p>
        <p>Phone: ${phone}</p>
      </div>

      <div class="details-section">
        <div class="section-title">Invoice Details</div>
        <p>
          <strong>Invoice Date:</strong>
          ${formatDate(invoice.issuedAt)}
        </p>
        <p>
          <strong>Due Date:</strong>
          ${formatDate(invoice.dueAt)}
        </p>
        <p>
          <strong>Job Completed:</strong>
          ${formatDate(job.completedAt)}
        </p>
      </div>
    </section>

    <section class="job-section">
      <div class="section-title">Service Details</div>
      <h3>${jobTitle}</h3>
      <p>${description}</p>
    </section>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Quantity / Hours</th>
          <th>Amount</th>
        </tr>
      </thead>

      <tbody>
        ${renderLineItems(lineItems, currency)}
      </tbody>
    </table>

    <section class="totals">
      <div class="total-row">
        <span>Subtotal</span>
        <strong>
          ${formatCents(invoice.subtotalCents, currency)}
        </strong>
      </div>

      <div class="total-row">
        <span>Tax (${taxPercentage}%)</span>
        <strong>
          ${formatCents(invoice.taxCents, currency)}
        </strong>
      </div>

      <div class="total-row grand-total">
        <span>Total</span>
        <span>
          ${formatCents(invoice.totalCents, currency)}
        </span>
      </div>
    </section>

    <section class="notes">
      <h3>Job Completion Notes</h3>
      <p>${completionNotes}</p>
    </section>

    <footer class="footer">
      <p>Thank you for your business.</p>
      <p>${companyName}</p>
    </footer>

  </main>
</body>
</html>`;
}