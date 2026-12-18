import { processExpiredPayments } from "./payment.service.js";

export const PAYMENT_EXPIRY_INTERVAL_MS = 15_000;

let timer: NodeJS.Timeout | null = null;
let running = false;

async function runExpirySweep(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const result = await processExpiredPayments(new Date());
    if (result.processed > 0 || result.cancelled > 0 || result.paid > 0) {
      console.log(
        `[payments] Expiry sweep: processed=${result.processed} cancelled=${result.cancelled} paid=${result.paid}`,
      );
    }
  } catch (error) {
    console.error(
      "[payments] Expiry worker error:",
      error instanceof Error ? error.message : "unknown error",
    );
  } finally {
    running = false;
  }
}

/**
 * Starts the in-process payment expiration worker. It runs immediately on
 * startup and every 15 seconds so unpaid appointments are cancelled and their
 * slots released even when no browser or API request is made.
 */
export function startPaymentExpiryWorker(): () => void {
  if (timer) return stopPaymentExpiryWorker;
  void runExpirySweep();
  timer = setInterval(() => void runExpirySweep(), PAYMENT_EXPIRY_INTERVAL_MS);
  timer.unref?.();
  return stopPaymentExpiryWorker;
}

export function stopPaymentExpiryWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
