// Privacy page (open for everybody) and "My account" of a patient or pharmacist: AI permission and deleting the account.
// The times on the privacy page are done by the database (043_privacy.sql, 042_private_photos.sql): change both together.
import { call, session } from '../api.js?v=68';
import { $, esc, when, toast, busy, modal, closeModal } from '../ui.js?v=68';
import { icon } from '../icons.js?v=68';
import { pushOff, installCard } from '../push.js?v=68';
import { CONTACT } from '../config.js?v=68';

const rows = list => `<dl class="privacy-list">${list.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;

export function privacy(el) {
  const s = session.get();
  el.innerHTML = `<div class="page-head"><div><h1>Your privacy</h1><p class="sub">What Mawjood saves about you, why, and how long.</p></div></div>
    <section class="panel"><h2>What we save</h2>${rows([
    ['Name, phone and email', 'To open your account, send you codes, and so the pharmacy knows whose order it is. We keep them until you delete the account.'],
    ['Your place', 'To find the nearest pharmacy. We keep the last place you chose, and nobody else sees it.'],
    ['Searches', 'To show pharmacies which medicines are missing in a district, without names. After 90 days we remove your name and exact place from them.'],
    ['Orders', 'The pharmacy of the order sees your name, phone and address, so it can prepare and deliver the medicine. We delete the address 30 days after the order closes.'],
    ['Prescription photo', 'Only you and the pharmacy of the order can open it. We delete it 30 days after the order closes.'],
    ['Errors', 'When something breaks, the site sends us the kind of error and the page, without your name, phone or what you wrote. We delete it after 30 days.'],
    ['Pharmacy license', 'Only the Mawjood admin and the pharmacist who sent it can open it. We delete it 90 days after a rejection.']])}</section>
    <section class="panel" id="ai"><h2>When artificial intelligence reads your prescription</h2>
      <p>If you choose "Read the prescription", the photo goes to Google Gemini, which reads the medicine names. We ask for your permission first, and you can always add the medicines by hand instead.</p>
      <p>We use the free plan of Gemini. Google may keep the photo, and people at Google may look at it to improve their products. Cover the names on the prescription before you take the photo.</p>
      <p>When a medicine is not in our list, only its name goes to Gemini to look for it on the web.</p></section>
    <section class="panel"><h2>Who helps us run the site</h2>
      <p>The data is saved at Supabase, emails go out through Brevo, and the maps come from OpenStreetMap, which also gets your place when you use "My current location", to write the street name. When you ask for the way to a pharmacy, both places go to the route service OSRM. Medicine photos open from dwaprices.com and chefaa.com. Phone notifications go encrypted through Google, Apple, Mozilla or Microsoft, and never name the medicine. We do not sell your data and we show no ads.</p></section>
    <section class="panel"><h2>Delete your account</h2>
      <p>You can delete it at any time from "My account". Your name, phone, email, place, alerts and photos are deleted. The pharmacy keeps only the medicine and the date of old orders, without your name.</p>
      ${s && s.role !== 'admin' ? `<a class="btn ghost" href="#/account">${icon('user', 17)} My account</a>` : ''}
      ${CONTACT ? `<p><span>Questions about your data:</span> <bdi data-noi18n>${esc(CONTACT)}</bdi></p>` : ''}</section>`;
}

// the question before the first prescription goes to the AI -> true when the patient agrees
export function askAi() {
  return new Promise(done => {
    const box = modal(`<h2>Google Gemini reads the photo</h2>
      <p>To read the medicine names, the photo of the prescription goes to Google Gemini.</p>
      <p>We use the free plan of Gemini. Google may keep the photo, and people at Google may look at it to improve their products. Cover the names on the prescription before you take the photo.</p>
      <p><a href="#/privacy">Read more about your privacy</a></p>
      <div class="row" style="margin-top:14px"><button id="ai-yes">I agree, read it</button><button class="ghost" data-close>No, I will add them by hand</button></div>`);
    let yes = false;
    $('#ai-yes', box).onclick = e => busy(e.currentTarget, async () => { await call('set_ai_consent', { p_agree: true }); yes = true; closeModal(); });
    const win = $('#modal'), watch = new MutationObserver(() => { if (win.classList.contains('hidden')) { watch.disconnect(); done(yes); } });
    watch.observe(win, { attributes: true, attributeFilter: ['class'] });         // any way of closing the window is an answer
  });
}

export async function myAccount(el) {
  const u = await call('my_account');
  el.innerHTML = `<div class="page-head"><div><h1>My account</h1></div></div>
    <section class="panel"><dl class="facts-list"><div><dt>Name</dt><dd data-noi18n>${esc(u.name)}</dd></div><div><dt>Phone</dt><dd><bdi>${esc(u.phone)}</bdi></dd></div>
      ${u.email ? `<div><dt>Email</dt><dd><bdi data-noi18n>${esc(u.email)}</bdi></dd></div>` : ''}<div><dt>Member since</dt><dd>${when(u.created_at)}</dd></div></dl>
      <p style="margin-bottom:0"><a href="#/privacy">What Mawjood saves about you</a></p></section>
    ${u.role === 'patient' ? `<section class="panel"><h2>Google Gemini reads my prescriptions</h2>
      <p class="muted" id="ai-now">${u.ai_consent ? 'You agreed. You can take it back at any time.' : 'Not allowed. We ask you when you want us to read a prescription.'}</p>
      ${u.ai_consent ? '<button class="ghost" id="ai-off">Do not allow it any more</button>' : ''}</section>` : ''}
    <div id="install-box"></div>
    <section class="panel"><h2>Delete the account</h2>
      <p class="muted">${u.role === 'pharmacist' ? 'Your pharmacy leaves the search, and its stock, your name, phone and license are deleted. Patients keep their old orders.'
    : 'Your name, phone, email, place, alerts and photos are deleted. Old orders stay at the pharmacy without your name.'} This can not be undone.</p>
      ${u.demo ? '<p class="hint">A shared demo account can not be deleted.</p>' : `<button class="danger" id="del">Delete my account</button>`}</section>`;
  installCard($('#install-box'));
  if ($('#ai-off')) $('#ai-off').onclick = e => busy(e.currentTarget, async () => { await call('set_ai_consent', { p_agree: false }); toast('Saved.'); myAccount(el); });
  if ($('#del')) $('#del').onclick = () => {
    const box = modal(`<h2>Delete the account for ever?</h2><p>Write your password to confirm. This can not be undone.</p>
      <form id="df"><label for="dp">Password</label><input id="dp" name="password" type="password" autocomplete="current-password" required>
      <div class="row" style="margin-top:14px"><button type="submit" class="danger">Delete my account</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    $('#df', box).onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        await call('delete_account', { p_password: e.target.password.value });
        await pushOff();
        closeModal(); leave('#/'); toast('Your account was deleted.');
      });
    };
  };
}

// The next person on this phone finds nothing of this user: not the address, the last search or the prescription.
export function leave(hash) {
  session.clear();
  try { Object.keys(localStorage).filter(k => /^mawjood\.(address|where)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch { /* private mode */ }
  dispatchEvent(new Event('mawjood:leave'));
  location.hash = hash;
}
