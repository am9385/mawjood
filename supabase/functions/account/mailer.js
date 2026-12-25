// The only file that knows who sends the emails. To change the provider, write another function with the same shape.
// Brevo has a free plan (300 emails a day) and needs only a confirmed sender address, not a domain.
export function brevo(key, from) {
  return {
    ready: !!(key && from),
    async send({ to, subject, text }) {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: 'Mawjood', email: from }, to: [{ email: to }], subject, textContent: text }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error('brevo ' + r.status);
    },
  };
}
