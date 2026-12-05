// Remove the photo files of products that no longer exist (owner,
// 2026-12-05: "Delete images"). The 271 designs deleted with their SKU
// series on 2 Dec went from the database, where only the rows can be
// removed: their files — about 1,500 — stayed in the playbook-products
// bucket, shown by nothing. Only the Storage API can remove a file, so the
// database hands the paths it found to this action (pb_purge_deleted_photos,
// the shared secret; nobody signs in to call it).
// Nothing a path says is trusted. A file goes only when
//   * it sits directly in a product's folder (<product id>/<file>),
//   * no product with that id exists, and
//   * no photo row names it.
// Everything else stays where it is and is counted as kept. `dry_run` checks
// and counts without removing. One pb_activity line per call that removed
// something says how many went (a product timeline never shows it: it
// belongs to no product).
import { enc, logActivity, sel } from './db.ts';
import { HttpError } from './http.ts';
import { removeFiles } from './productDelete.ts';

const FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[^/]+$/i;
/** Files in one call: one Storage request, and the look-ups stay short. */
export const PURGE_MAX = 200;
const LOOK = 50;

/** The product folder a path sits in (lower case), or null when it is not `<product id>/<file>`. */
export const folderOf = (path: string): string | null => FILE.exec(path)?.[1].toLowerCase() ?? null;

/** The paths that may go: in a product folder, of a product that is gone, named by no photo row. Pure. */
export function purgeable(paths: string[], liveProducts: Set<string>, listed: Set<string>): string[] {
  return [...new Set(paths)].filter(p => { const f = folderOf(p); return !!f && !liveProducts.has(f) && !listed.has(p); });
}

const quoted = (list: string[]) => list.map(v => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',');

export async function purgeDeletedPhotos(b: { paths?: unknown; dry_run?: unknown }): Promise<{ ok: true; asked: number; removed: number; left: number; kept: number; dry_run: boolean }> {
  const paths = Array.isArray(b.paths) ? [...new Set(b.paths.filter((p): p is string => typeof p === 'string' && p.length > 0 && p.length <= 300))] : [];
  if (!paths.length) throw new HttpError(400, 'paths is required.');
  if (paths.length > PURGE_MAX) throw new HttpError(400, `At most ${PURGE_MAX} files in one call.`);
  const dry = b.dry_run === true;
  const folders = [...new Set(paths.map(folderOf).filter((f): f is string => !!f))];
  const live = new Set<string>(), listed = new Set<string>();
  for (let i = 0; i < folders.length; i += LOOK) {
    for (const r of await sel<{ id: string }>(`pb_products?id=in.(${folders.slice(i, i + LOOK).join(',')})&select=id`)) live.add(r.id.toLowerCase());
  }
  const inFolder = paths.filter(p => folderOf(p));
  for (let i = 0; i < inFolder.length; i += LOOK) {
    for (const r of await sel<{ path: string }>(`pb_product_images?path=in.(${enc(quoted(inFolder.slice(i, i + LOOK)))})&select=path`)) listed.add(r.path);
  }
  const go = purgeable(paths, live, listed), kept = paths.length - go.length;
  if (dry || !go.length) return { ok: true, asked: paths.length, removed: 0, left: 0, kept, dry_run: dry };
  const left = await removeFiles(go);
  const removed = go.length - left;
  if (removed > 0) await logActivity({ action: 'photos_purged', details: { files: removed, ...(left ? { files_left: left } : {}), ...(kept ? { kept } : {}), products: new Set(go.map(folderOf)).size, note: 'Photo files of products that no longer exist.' } });
  return { ok: true, asked: paths.length, removed, left, kept, dry_run: false };
}
