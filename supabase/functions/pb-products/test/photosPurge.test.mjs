// node --test --experimental-strip-types supabase/functions/pb-products/test/
// Photo files of products that no longer exist: what may go, what must stay, and what a call removes.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.Deno = { env: { get: (k) => (k === 'SUPABASE_URL' ? 'https://sb.example' : 'test') } };
const { purgeDeletedPhotos, purgeable, folderOf, PURGE_MAX } = await import('../photosPurge.ts');

const GONE = '11111111-2222-4333-8444-555555555555', GONE2 = '99999999-2222-4333-8444-555555555555', LIVE = 'aaaaaaaa-2222-4333-8444-555555555555';

/** A fake database + storage. `w.products`: ids that still exist; `w.rows`: paths a photo row names. */
function world(w = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = decodeURIComponent(String(url)), method = init.method || 'GET';
    const ok = (body, status = 200) => new Response(JSON.stringify(body), { status });
    calls.push(`${method} ${u.replace('https://sb.example', '').split('?')[0]}`);
    if (u.includes('/rest/v1/pb_products?')) return ok((w.products || []).filter(id => u.includes(id)).map(id => ({ id })));
    if (u.includes('/rest/v1/pb_product_images?')) return ok((w.rows || []).filter(p => u.includes(`"${p}"`)).map(path => ({ path })));
    if (u.includes('/storage/v1/object/playbook-products') && method === 'DELETE') {
      w.removed = JSON.parse(init.body).prefixes;
      if (w.storageFails) return ok({ message: 'down' }, 500);
      return ok(w.removed.slice(0, w.removed.length - (w.storageMisses || 0)).map(name => ({ name })));
    }
    if (u.includes('/rest/v1/pb_activity')) { w.logged = JSON.parse(init.body)[0]; return ok([{}], 201); }
    return ok([], 404);
  };
  return calls;
}

test('a path is a file directly in a product folder, or it is nothing', () => {
  assert.equal(folderOf(`${GONE}/1.jpg`), GONE);
  assert.equal(folderOf(`${GONE.toUpperCase()}/1.JPG`), GONE);
  for (const bad of ['1.jpg', `${GONE}`, `${GONE}/`, `${GONE}/a/1.jpg`, `x/${GONE}/1.jpg`, `../${GONE}/1.jpg`, 'not-a-uuid/1.jpg', '']) assert.equal(folderOf(bad), null, bad);
});

test('only files of products that are gone, which no photo row names, may go', () => {
  const paths = [`${GONE}/1.jpg`, `${GONE}/2.jpg`, `${GONE}/2.jpg`, `${LIVE}/1.jpg`, `${GONE2}/1.webp`, 'loose.jpg', `${GONE}/deep/3.jpg`];
  assert.deepEqual(purgeable(paths, new Set([LIVE]), new Set([`${GONE2}/1.webp`])), [`${GONE}/1.jpg`, `${GONE}/2.jpg`]);
  assert.deepEqual(purgeable(paths, new Set([LIVE, GONE]), new Set()), [`${GONE2}/1.webp`]);
});

test('a call removes what may go, keeps the rest and leaves one line in the log', async () => {
  const w = { products: [LIVE], rows: [`${GONE2}/1.webp`] };
  const calls = world(w);
  const r = await purgeDeletedPhotos({ paths: [`${GONE}/1.jpg`, `${GONE}/2.jpg`, `${LIVE}/1.jpg`, `${GONE2}/1.webp`, 'loose.jpg'] });
  assert.deepEqual(r, { ok: true, asked: 5, removed: 2, left: 0, kept: 3, dry_run: false });
  assert.deepEqual(w.removed, [`${GONE}/1.jpg`, `${GONE}/2.jpg`]);
  assert.equal(w.logged.action, 'photos_purged');
  assert.deepEqual([w.logged.details.files, w.logged.details.kept, w.logged.details.products, w.logged.product_id], [2, 3, 1, null]);
  // looked up first, removed after
  assert.ok(calls.findIndex(c => c.startsWith('DELETE /storage')) > calls.findIndex(c => c.includes('pb_product_images')));
});

test('a dry run looks and counts, and removes nothing', async () => {
  const w = { products: [LIVE] };
  world(w);
  const r = await purgeDeletedPhotos({ paths: [`${GONE}/1.jpg`, `${LIVE}/1.jpg`], dry_run: true });
  assert.deepEqual(r, { ok: true, asked: 2, removed: 0, left: 0, kept: 1, dry_run: true });
  assert.equal(w.removed, undefined);
  assert.equal(w.logged, undefined);
});

test('nothing may go: storage is not called', async () => {
  const w = { products: [LIVE, GONE] };
  world(w);
  const r = await purgeDeletedPhotos({ paths: [`${GONE}/1.jpg`, `${LIVE}/1.jpg`] });
  assert.deepEqual(r, { ok: true, asked: 2, removed: 0, left: 0, kept: 2, dry_run: false });
  assert.equal(w.removed, undefined);
});

test('files storage could not remove are counted as left, and a call that removed nothing logs nothing', async () => {
  const w = { storageMisses: 1 };
  world(w);
  assert.deepEqual(await purgeDeletedPhotos({ paths: [`${GONE}/1.jpg`, `${GONE}/2.jpg`] }), { ok: true, asked: 2, removed: 1, left: 1, kept: 0, dry_run: false });
  assert.equal(w.logged.details.files_left, 1);
  const w2 = { storageFails: true };
  world(w2);
  assert.deepEqual(await purgeDeletedPhotos({ paths: [`${GONE}/1.jpg`] }), { ok: true, asked: 1, removed: 0, left: 1, kept: 0, dry_run: false });
  assert.equal(w2.logged, undefined);
});

test('no paths, or too many, is refused', async () => {
  world();
  await assert.rejects(purgeDeletedPhotos({}), /paths is required/);
  await assert.rejects(purgeDeletedPhotos({ paths: [1, null, ''] }), /paths is required/);
  await assert.rejects(purgeDeletedPhotos({ paths: Array.from({ length: PURGE_MAX + 1 }, (_, i) => `${GONE}/${i}.jpg`) }), /At most/);
});
