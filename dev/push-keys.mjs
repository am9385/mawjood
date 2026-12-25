// Makes the two keys of the phone notifications, once for each server: node dev/push-keys.mjs
// Copy them into Supabase > Edge Functions > Secrets. Do not commit them and do not send them to anybody.
import { newKeys } from '../supabase/functions/push/webpush.js';
const k = await newKeys();
console.log(`VAPID_PUBLIC=${k.pub}\nVAPID_PRIVATE=${k.priv}`);
