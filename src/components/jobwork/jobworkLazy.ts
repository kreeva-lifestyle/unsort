// The Jobwork sheets and pages loaded on demand: the list is what someone
// opens the page for, so the job page, the job form, Share pending,
// Received on, the Ledger and Bulk pay are fetched when first needed — and quietly in the background
// once the list is on screen (prefetchJobworkParts). Render inside <Suspense>.
// Through retryImport, so a part a deploy renamed under an open tab heals itself.
import { retryImport } from '../../lib/retryImport';

const load = {
  detail: () => import('./JobDetailView'),
  form: () => import('./JobForm'),
  share: () => import('./PendingShareModal'),
  received: () => import('./ReceivedByDate'),
  ledger: () => import('./JobworkerLedger'),
  bulkPay: () => import('./BulkPayModal'),
};
export const JobDetailView = retryImport(load.detail);
export const JobForm = retryImport(load.form);
export const PendingShareModal = retryImport(load.share);
export const ReceivedByDate = retryImport(load.received);
export const JobworkerLedger = retryImport(load.ledger);
export const BulkPayModal = retryImport(load.bulkPay);

let started = false;
/** Fetch every part's code once; a failure only means it loads on first use. */
export function prefetchJobworkParts() {
  if (started) return;
  started = true;
  for (const f of Object.values(load)) f().catch(() => { started = false; });
}
