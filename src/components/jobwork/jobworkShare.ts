// Jobwork statements as images. The job and jobworker statements are built
// first and shown in the preview (JobSharePreview, owner 17 Dec: a preview
// window before sharing, as in Cash Challan); Share there sends the same image
// through the phone's share sheet (WhatsApp…), a download on desktop — same
// flow as the costing and PO shares. A missing photo just leaves the box out.
import { friendlyError } from '../../lib/friendlyError';
import { exportName } from '../../lib/exportName';
import { loadForCanvas } from '../minis/costing/costingShare';
import { skuThumbUrl } from '../../lib/skuThumbs';
import { renderJobStatement, renderVendorStatement } from './jobworkImage';
import { renderReceivedOn } from './receivedImage';
import type { ReceivedDoc } from './receivedPdf';
import { loadVendorOpen } from './jobworkApi';
import { isEmbroidery, type JobDetail } from './jobworkModel';
import { loadGujaratiFont } from './jobworkNotesGu';
import { loadLogo } from '../../lib/brandLogo';

type Toast = (m: string, t?: string) => void;

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) =>
  c.toBlob(b => (b ? res(b) : rej(new Error('Could not render the image'))), 'image/jpeg', 0.92));

async function send(blob: Blob, name: string, title: string, addToast: Toast) {
  const file = new File([blob], name, { type: 'image/jpeg' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] }) && nav.share) {
    try { await nav.share({ files: [file], title, text: title }); }
    catch (e) { if ((e as Error)?.name !== 'AbortError') addToast('Sharing failed — try again', 'error'); }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  addToast('Sharing not supported here — image downloaded', 'success');
}

/** A built statement: the image to share and, for the preview and Print, a
 *  data URL small enough for the print queue (1 MB a page). `title` goes with
 *  the shared image as before; `label` heads the preview (says which version). */
export interface ShareImage { blob: Blob; page: string; name: string; title: string; label: string }

async function pack(c: HTMLCanvasElement, name: string, title: string, label: string): Promise<ShareImage> {
  const blob = await toBlob(c);
  let page = '';
  for (const q of [0.92, 0.8, 0.65, 0.5]) { page = c.toDataURL('image/jpeg', q); if (page.length < 950_000) break; }
  return { blob, page, name, title, label };
}

/** One job's statement (with rate, bill and payments when `money`). Throws on failure. */
export async function jobImage(d: JobDetail, money: boolean, photoUrl: string | null): Promise<ShareImage> {
  // The SKU's Dropbox thumbnail first, the costing sheet's photo after.
  const thumb = await skuThumbUrl(d.job.sku);
  const photo = (thumb ? await loadForCanvas(thumb) : null) ?? (photoUrl ? await loadForCanvas(photoUrl) : null);
  await loadLogo();
  // An embroidery paper ends with notes in Gujarati: their face must be in before the canvas is drawn.
  if (isEmbroidery(d.job.job_type)) await loadGujaratiFont();
  const title = `Jobwork JW #${d.job.jw_number} — ${d.job.sku}`;
  return pack(renderJobStatement(d, money, photo), exportName('Jobwork', [`JW${d.job.jw_number}`, d.job.sku], 'jpg'), title,
    `${title}${money ? ' · with rate & payments' : ''}`);
}

/** Every open job of one jobworker (with dues when `money`). Throws on failure or when nothing is open. */
export async function vendorImage(vendor: string, money: boolean): Promise<ShareImage> {
  const { details, error } = await loadVendorOpen(vendor);
  if (error) throw error;
  if (!details.length) throw new Error(`No open jobs with ${vendor}`);
  // One small thumbnail per job (cached, 256px) — a missing one leaves its box out.
  const photos = await Promise.all(details.map(async d => { const u = await skuThumbUrl(d.job.sku); return u ? loadForCanvas(u) : null; }));
  await loadLogo();
  const title = `Jobwork pending — ${vendor}`;
  return pack(renderVendorStatement(vendor, details, money, photos), exportName('Jobwork', [vendor, 'open'], 'jpg'), title,
    `${title}${money ? ' · with dues' : ''}`);
}

/** Share a built statement: the share sheet on a phone, a download on desktop. */
export const sendImage = (img: ShareImage, addToast: Toast) => send(img.blob, img.name, img.title, addToast);

/** Received on <date> (one jobworker or all) as an image, with SKU photos. */
export async function shareReceived(d: Omit<ReceivedDoc, 'photos'>, addToast: Toast) {
  let blob: Blob;
  try {
    const skus = [...new Set(d.rows.map(r => r.job?.sku).filter((x): x is string => !!x))];
    const imgs = await Promise.all(skus.map(async s => { const u = await skuThumbUrl(s); return [s, u ? await loadForCanvas(u) : null] as const; }));
    await loadLogo();
    blob = await toBlob(renderReceivedOn({ ...d, photos: Object.fromEntries(imgs) }));
  } catch (e) { addToast(friendlyError(e, 'Could not build the image'), 'error'); return; }
  await send(blob, exportName('Jobwork-Received', [d.date, d.vendor ?? 'All'], 'jpg'), `Jobwork received ${d.date}${d.vendor ? ` — ${d.vendor}` : ''}`, addToast);
}
