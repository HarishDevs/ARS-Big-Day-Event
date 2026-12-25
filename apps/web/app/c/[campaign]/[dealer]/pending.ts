const pendingKey = (campaign: string, dealer: string) => `bigday-code:${campaign}/${dealer}`.toLowerCase();
export interface Pending { verificationId: string; last4: string; resendAt: number; expiresAt: number }
/** Phones often reload the page while the customer reads the message, so the code request is kept for this tab. The number itself is not. */
export function codePending(campaign: string, dealer: string): Pending | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(pendingKey(campaign, dealer)) ?? 'null') as Pending | null;
    return saved && saved.expiresAt > Date.now() ? saved : null;
  } catch { return null; }
}
export function keepPending(campaign: string, dealer: string, value: Pending | null): void {
  try {
    if (value) sessionStorage.setItem(pendingKey(campaign, dealer), JSON.stringify(value));
    else sessionStorage.removeItem(pendingKey(campaign, dealer));
  } catch { /* Without storage only a reload loses the request. */ }
}
