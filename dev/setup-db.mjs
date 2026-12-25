// Rebuilds the LOCAL database "mawjood" from the migrations and the seed. It deletes the old local copy first.
import { build } from './build-db.mjs';
try {
  const db = await build('mawjood');
  const n = (await db.query('select (select count(*) from public.medicines) m, (select count(*) from public.pharmacies) p')).rows[0];
  console.log(`Local database ready: ${db.files} files, ${n.m} medicines, ${n.p} pharmacies.`);
  await db.end();
} catch (e) { console.error(e.message); process.exit(1); }
