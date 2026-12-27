// The Purchase Orders sheets and pages loaded on demand: the list is what
// someone opens the page for, so the form, detail, receive, challan, print, pendency
// and contacts code is fetched when first needed — and quietly in the
// background once the list is on screen (prefetchPoParts), so a tap is
// still instant. Fabric analysis (admin and manager only) is never
// prefetched: it loads on its first tap. Render each inside <Suspense>.
// Through retryImport, so a part a deploy renamed under an open tab heals
// itself.
import { retryImport } from '../../lib/retryImport';

const load = {
  form: () => import('./POForm'),
  detail: () => import('./PODetail'),
  receive: () => import('./POReceive'),
  challan: () => import('./POReceiveChallan'),
  print: () => import('./POPrintOverlay'),
  pendency: () => import('./PendencyReport'),
  contacts: () => import('../contacts/Contacts'),
};
export const POForm = retryImport(load.form);
export const PODetail = retryImport(load.detail);
export const POReceive = retryImport(load.receive);
export const POReceiveChallan = retryImport(load.challan);
export const POPrintOverlay = retryImport(load.print);
export const PendencyReport = retryImport(load.pendency);
export const Contacts = retryImport(load.contacts);
export const FabricAnalysis = retryImport(() => import('./fabric/FabricAnalysis'));

let started = false;
/** Fetch every part's code once; a failure only means it loads on first use. */
export function prefetchPoParts() {
  if (started) return;
  started = true;
  for (const f of Object.values(load)) f().catch(() => { started = false; });
}
