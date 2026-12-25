// The logic of the edge function "account": everything that sends a code by email.
// The database makes the code and gives it only to this function (service role). The browser never sees it.
// index.ts runs it on Supabase, dev/server.mjs runs the same file locally with a fake mailbox.
const ACTIONS = {
  register_patient: ['p_name', 'p_phone', 'p_area', 'p_password', 'p_email'],
  register_pharmacy: ['p_owner_name', 'p_phone', 'p_password', 'p_name', 'p_address', 'p_pharmacy_phone', 'p_opens', 'p_closes', 'p_closed_days', 'p_area', 'p_lat', 'p_lng', 'p_license', 'p_email'],
  resend_code: ['p_phone'],
  request_reset: ['p_phone'],
  start_email: ['p_token', 'p_email'],
};
const NOT_READY = 'New accounts and password reset are not available yet, because Mawjood can not send emails at the moment.';

const WHAT = {
  verify: ['Your Mawjood verification code', 'Your verification code is', 'كود تأكيد حسابك في موجود هو'],
  reset: ['Your Mawjood password reset code', 'Your password reset code is', 'كود تغيير كلمة السر في موجود هو'],
  email: ['Confirm your email for Mawjood', 'Your code to confirm this email is', 'كود تأكيد الإيميل ده في موجود هو'],
};
export function message({ email, code, purpose }) {
  const [subject, en, ar] = WHAT[purpose];
  return { to: email, subject,
    text: `${en} ${code}. It works for 5 minutes. If you did not ask for it, ignore this email and do not give the code to anybody.\n\n`
      + `${ar} ${code}. صالح لمدة 5 دقايق. لو ماطلبتوش، تجاهل الرسالة وماتديش الكود لحد.\n` };
}

export async function handle(body, { rpc, mailer }) {
  const action = String(body?.action ?? '');
  if (action === 'status') return { ready: mailer.ready };
  const names = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!names) return { error: 'Unknown action.' };
  if (!mailer.ready) return { error: NOT_READY, not_ready: true };
  let r;
  try { r = await rpc(action, Object.fromEntries(names.map(k => [k, body.args?.[k] ?? null]))); }
  catch (e) { return { error: e.message }; }
  if (r?.error) return { error: r.error };
  if (r?.code) {
    try { await mailer.send(message(r)); }
    catch (e) { console.error('mail', String(e.message).replace(/\d{6}/g, '******')); return { error: 'The email could not be sent. Check the address and try again in a minute.' }; }
  }
  return { ok: true };
}
