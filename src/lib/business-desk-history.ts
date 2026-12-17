type QuoteHistoryRecord = {
  id: string;
  customer_id: string;
  quote_number: string;
  status: string;
  currency: string;
  total_minor: number | string;
  issued_on: string;
};

type InvoiceHistoryRecord = {
  id: string;
  customer_id: string;
  invoice_number: string;
  status: string;
  currency: string;
  total_minor: number | string;
  issued_on: string;
};

type PaymentHistoryRecord = {
  id: string;
  invoice_id: string;
  amount_minor: number | string;
  currency: string;
  method: string;
  paid_at: string;
};

export type BusinessCustomerHistoryEntry = {
  id: string;
  date: string;
  kind: "quote" | "invoice" | "payment";
  reference: string;
  status: string | null;
  amount_minor: number | string;
  currency: string;
  method: string | null;
};

export function getBusinessCustomerHistory(
  customerId: string,
  quotes: QuoteHistoryRecord[],
  invoices: InvoiceHistoryRecord[],
  payments: PaymentHistoryRecord[],
): BusinessCustomerHistoryEntry[] {
  const customerInvoices = invoices.filter(invoice => invoice.customer_id === customerId);
  const invoiceNumbers = new Map(customerInvoices.map(invoice => [invoice.id, invoice.invoice_number]));
  return [
    ...quotes.filter(quote => quote.customer_id === customerId).map(quote => ({
      id: `quote:${quote.id}`,
      date: quote.issued_on,
      kind: "quote" as const,
      reference: quote.quote_number,
      status: quote.status,
      amount_minor: quote.total_minor,
      currency: quote.currency,
      method: null,
    })),
    ...customerInvoices.map(invoice => ({
      id: `invoice:${invoice.id}`,
      date: invoice.issued_on,
      kind: "invoice" as const,
      reference: invoice.invoice_number,
      status: invoice.status,
      amount_minor: invoice.total_minor,
      currency: invoice.currency,
      method: null,
    })),
    ...payments.filter(payment => invoiceNumbers.has(payment.invoice_id)).map(payment => ({
      id: `payment:${payment.id}`,
      date: payment.paid_at,
      kind: "payment" as const,
      reference: invoiceNumbers.get(payment.invoice_id) ?? "",
      status: null,
      amount_minor: payment.amount_minor,
      currency: payment.currency,
      method: payment.method,
    })),
  ].sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id));
}
