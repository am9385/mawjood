// The private bucket of Supabase Storage. It has no policies, so only the edge functions (service role) can open it.
export const bucket = db => {
  const b = db.storage.from('private');
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    put: async (path, bytes, type) => { ok(await b.upload(path, bytes, { contentType: type, upsert: true })); },
    url: async path => ok(await b.createSignedUrl(path, 300)).signedUrl,
    remove: async paths => { ok(await b.remove(paths)); },
  };
};
