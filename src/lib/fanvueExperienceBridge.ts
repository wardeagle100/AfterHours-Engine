/**
 * Fanvue Experiences purchase bridge (fan surface iframe → parent).
 *
 * Fulfilment rule: treat `purchase-result` as UI-only. NEVER grant entitlements
 * from postMessage — grant only after signed webhooks
 * (`app.experience.action.payment.succeeded`, subscription activated,
 * `creator.payment.succeeded` for post|message).
 */

export const FANVUE_ORIGIN_RE =
  /^https:\/\/([a-z0-9-]+\.)*fanvue\.com$/i;

export function isFanvueOrigin(origin: string): boolean {
  return FANVUE_ORIGIN_RE.test(origin);
}

export type PurchaseRequestMessage = {
  type: "fanvue:experience:purchase-request";
  externalActionId: string;
  /** Attribution — use ViewerSession id so webhooks can join the grant. */
  clientReferenceId: string;
};

export type PurchaseResultMessage = {
  type: "fanvue:experience:purchase-result";
  status: "succeeded" | "failed" | "cancelled";
  externalActionId: string;
  clientReferenceId?: string;
  purchaseReference?: string;
};

export function buildPurchaseRequest(params: {
  externalActionId: string;
  /** ViewerSession id — echoed on webhook as client_reference_id. */
  sessionId: string;
}): PurchaseRequestMessage {
  return {
    type: "fanvue:experience:purchase-request",
    externalActionId: params.externalActionId,
    clientReferenceId: params.sessionId,
  };
}

/** postMessage purchase-request to Fanvue parent (fan surface). */
export function postPurchaseRequest(
  params: { externalActionId: string; sessionId: string },
  target: Window = window.parent,
): void {
  const message = buildPurchaseRequest(params);
  target.postMessage(message, "*");
}

/**
 * Handle purchase-result for UX only (stop spinner / show toast).
 * Explicitly does not call any entitlement grant path.
 */
export function handlePurchaseResultUiOnly(
  event: MessageEvent,
  onUi: (result: PurchaseResultMessage) => void,
): void {
  if (!isFanvueOrigin(event.origin)) {
    return;
  }
  const data = event.data as PurchaseResultMessage | undefined;
  if (!data || data.type !== "fanvue:experience:purchase-result") {
    return;
  }
  // UI only — NEVER grant entitlements from this message.
  onUi(data);
}
