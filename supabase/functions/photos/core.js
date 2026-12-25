// Private photos: prescriptions of orders and pharmacy licenses. The files are in a private place; the database says who may see one.
//   upload {token, kind: 'rx' | 'license', image}  -> {id}
//   view   {token, id}                              -> {url} that works for 5 minutes
//   tidy   {}                                       -> deletes the photos whose time is over (the database allows it once in 10 minutes)
// store = { put(path, bytes, type), url(path), remove(paths) }
import { parseImage } from '../_shared/image.js';

export async function tidy({ rpc, store }) {
  const due = await rpc('photos_due', {});
  for (const p of due?.move ?? []) {                                             // from the time when photos were inside the database
    const img = parseImage(p.image);
    if (!img) continue;
    const path = `${p.kind}/${p.id}.${img.ext}`;
    await store.put(path, img.bytes, img.type);
    await rpc('photo_moved', { p_id: p.id, p_path: path });
  }
  const old = due?.remove ?? [];
  if (!old.length) return;
  const paths = old.map(p => p.path).filter(Boolean);
  if (paths.length) await store.remove(paths);                                   // the file first: a row without a file is tried again
  await rpc('photos_removed', { p_ids: old.map(p => p.id) });
}

export async function handle(body, tools) {
  const { rpc, store } = tools;
  try {
    if (body?.action === 'upload') {
      const img = parseImage(body.image);
      if (!img) return { error: 'Choose a clear photo (JPG, PNG or WebP, up to 3 MB).' };
      const { id, path } = await rpc('photo_start', { p_token: body.token, p_kind: body.kind, p_ext: img.ext });
      try { await store.put(path, img.bytes, img.type); }
      catch (e) { console.error('photo', e.message); await rpc('photos_removed', { p_ids: [id] }); return { error: 'The photo could not be saved. Try again in a minute.' }; }
      return { id };
    }
    if (body?.action === 'view') {
      const p = await rpc('photo_view', { p_token: body.token, p_id: String(body.id ?? '') });
      return { url: p.image ?? await store.url(p.path) };
    }
    if (body?.action === 'tidy') { await tidy(tools); return { ok: true }; }
    return { error: 'Unknown action.' };
  } catch (e) { return { error: e.message }; }
}
