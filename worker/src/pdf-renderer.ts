import { chromium } from "playwright";

export interface RenderInvoicePdfInput {
  html: string;
}

export async function renderInvoicePdf(
  input: RenderInvoicePdfInput,
): Promise<Buffer> {
  if (!input.html.trim()) {
    throw new Error("Invoice HTML cannot be empty.");
  }

  const browser = await chromium.launch({
    headless: true,
  });

  try {
    const page = await browser.newPage();

    await page.setContent(input.html, {
      waitUntil: "networkidle",
    });

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      margin: {
        top: "15mm",
        right: "15mm",
        bottom: "15mm",
        left: "15mm",
      },
    });

    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}