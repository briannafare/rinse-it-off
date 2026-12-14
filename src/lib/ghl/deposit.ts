/** Every Rinse It Off estimate asks for a 50% deposit (Bri, 2026-12-14). One shape for /quote and Maggie.
 *  Proven live 2026-12-14 by create → send → accept on test estimates: GHL turns the accepted estimate
 *  into an invoice with two 50% payments and sends the customer straight to pay the first one.
 *  - GHL rejects acceptance with ONE schedule ("Payment should have 2 or more schedules"), which is
 *    what the old single-schedule shape did. It saved fine; it only broke when a customer tapped Accept.
 *  - scheduleDateType "custom" + a dueDate on the second payment is the only way found to stop both
 *    halves coming due on the accept day. We pass the estimate's expiry date; the crew bills the
 *    balance after the job anyway.
 *  - directPayments: after Accept the customer lands on the deposit payment page. */
export function depositOnAccept(balanceDue: string): Record<string, unknown> {
  return {
    paymentScheduleConfig: {
      type: "percentage",
      dateConfig: { depositDateType: "estimate_accepted", scheduleDateType: "custom" },
      schedules: [{ value: 50 }, { value: 50, dueDate: balanceDue }],
    },
    autoInvoice: { enabled: true, directPayments: true },
  };
}

export const DEPOSIT_TERM = "<li>Half is due when you accept, to hold your day. The other half is due when the job is done</li>";
