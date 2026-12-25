// Router: one page per hash (#/patient/search ...). Each user type has its own pages and menu.
import { session, call, report } from './api.js?v=68';
import { $, esc, toast, plain, passwordToggles, closeModal, pagePlace, Left } from './ui.js?v=68';
import { icon } from './icons.js?v=68';
import * as publicPages from './pages/public.js?v=68';
import * as patient from './pages/patient.js?v=68';
import { prescription } from './pages/prescription.js?v=68';
import * as pharmacist from './pages/pharmacist.js?v=68';
import * as admin from './pages/admin.js?v=68';
import { privacy, myAccount, leave } from './pages/account.js?v=68';
import { pushOff, worker } from './push.js?v=68';
import { notifications } from './pages/common.js?v=68';  // pharmacist inbox
import { getLang, setLang, startI18n } from './i18n.js?v=68';

const ROUTES = {
  '/': { page: publicPages.home },
  '/login': { page: publicPages.login },
  '/admin': { page: publicPages.adminLogin },                               // the admin's own link: .../web/admin/
  '/register': { page: publicPages.register },
  '/verify': { page: publicPages.verify },
  '/forgot': { page: publicPages.forgot },
  '/register-pharmacy': { page: publicPages.registerPharmacy },
  '/email': { page: publicPages.addEmail },                                  // an account without an email adds one
  '/phone': { page: publicPages.phone },                                     // messages of the shared demo numbers
  '/privacy': { page: privacy },
  '/account': { login: true, page: myAccount },                              // patient and pharmacist: the name at the top opens it

  '/patient/search': { role: 'patient', page: patient.search },
  '/patient/prescription': { role: 'patient', page: prescription },
  '/patient/reservations': { role: 'patient', page: patient.reservations },
  '/patient/alerts': { role: 'patient', page: patient.inbox },             // alerts now live on the Notifications page
  '/patient/notifications': { role: 'patient', page: patient.inbox },

  '/pharmacist/requests': { role: 'pharmacist', page: pharmacist.requests },
  '/pharmacist/stock': { role: 'pharmacist', page: pharmacist.stock },
  '/pharmacist/upload': { role: 'pharmacist', page: pharmacist.upload },
  '/pharmacist/demand': { role: 'pharmacist', page: pharmacist.demand },
  '/pharmacist/pharmacy': { role: 'pharmacist', page: pharmacist.myPharmacy },
  '/pharmacist/notifications': { role: 'pharmacist', page: notifications },

  '/admin/pharmacies': { role: 'admin', page: admin.pharmacies },
  '/admin/catalog': { role: 'admin', page: admin.catalog },
  '/admin/reports': { role: 'admin', page: admin.reports },
  '/admin/shortage': { role: 'admin', page: admin.shortage },
  '/admin/system': { role: 'admin', page: admin.system },
  '/admin/account': { role: 'admin', page: admin.account },
};

// Few, clear places per user type. Each item: [path, label, icon, other paths that belong to it]
const MENUS = {
  guest: [['/', 'Home', 'pin'], ['/register-pharmacy', 'For pharmacies', 'store'], ['/register', 'Create account', 'user'], ['/login', 'Log in', 'logout']],
  patient: [['/patient/search', 'Find medicine', 'search', ['/patient/prescription']], ['/patient/reservations', 'My reservations', 'ticket'],
            ['/patient/notifications', 'Notifications', 'bell', ['/patient/alerts']]],
  pharmacist: [['/pharmacist/requests', 'Orders', 'inbox'], ['/pharmacist/stock', 'Stock', 'box', ['/pharmacist/upload']],
               ['/pharmacist/demand', 'Local demand', 'chart'], ['/pharmacist/pharmacy', 'My pharmacy', 'store'], ['/pharmacist/notifications', 'Notifications', 'bell']],
  admin: [['/admin/pharmacies', 'Pharmacies', 'store'], ['/admin/catalog', 'Catalog', 'pill'], ['/admin/reports', 'Reports', 'flag'],
          ['/admin/shortage', 'Shortage', 'file'], ['/admin/system', 'System', 'clock'], ['/admin/account', 'Password', 'lock']],
};

// small numbers on the menu, so the user sees where something is waiting
const BADGES = {
  patient: async () => ({ '/patient/reservations': (await call('my_reservations')).filter(r => ['waiting', 'accepted', 'on_the_way'].includes(r.status)).length }),
  pharmacist: async () => ({ '/pharmacist/requests': (await call('pending_requests')).filter(r => r.status !== 'on_the_way').length }),
  admin: async () => {
    const [p, r, l] = await Promise.all([call('pending_pharmacies'), call('open_reports'), call('late_orders')]);
    return { '/admin/pharmacies': p.length, '/admin/reports': r.length + l.length };
  },
};
async function drawBadges(role) {
  if (!BADGES[role]) return;
  try {
    const counts = await BADGES[role]();
    document.querySelectorAll('#nav a, #tabbar a').forEach(a => {
      const n = counts[a.getAttribute('href').slice(1)];
      a.querySelector('.badge')?.remove();
      if (n) a.insertAdjacentHTML('beforeend', `<span class="badge" aria-label="${n} waiting">${n}</span>`);
    });
  } catch { /* badges are optional */ }
}

export const HOME = { patient: '/patient/search', pharmacist: '/pharmacist/requests', admin: '/admin/pharmacies' };

function parse() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  return { path, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function drawHeader(path) {
  const s = session.get();
  const role = s?.role || 'guest';
  const menu = path === '/admin' ? [] : MENUS[role];           // the admin page shows no site menu
  document.body.classList.toggle('logged', !!s);
  const on = (p, extra) => p === path || (extra || []).includes(path);
  const link = ([p, t, ic, extra], withIcon) => `<a href="#${p}" class="${on(p, extra) ? 'active' : ''} ${p === '/login' ? 'cta' : ''}"
    ${on(p, extra) ? 'aria-current="page"' : ''}>${withIcon ? icon(ic, 22) : ''}<span>${t}</span></a>`;
  $('#nav').innerHTML = menu.map(m => link(m, false)).join('');
  $('#tabbar').innerHTML = s ? menu.map(m => link(m, true)).join('') : '';
  $('#userbox').innerHTML = s
    ? `<${s.role === 'admin' ? 'div' : 'a href="#/account" title="My account"'} class="who"><span class="avatar" aria-hidden="true">${esc((s.name || '?').trim()[0].toUpperCase())}</span>
        <span class="who-text"><b>${esc(s.name)}</b><span>${esc(s.role)}</span></span></${s.role === 'admin' ? 'div' : 'a'}>
       <button class="ghost small" id="logout" title="Log out">${icon('logout', 17)}<span class="hide-sm">Log out</span></button>`
    : '';
  const ar = getLang() === 'ar';                              // language switch, for everyone
  $('#userbox').insertAdjacentHTML('beforeend', `<button class="ghost small lang-btn" id="lang" data-noi18n
    lang="${ar ? 'en' : 'ar'}" title="${ar ? 'English' : 'عربي'}">${ar ? 'English' : 'عربي'}</button>`);
  $('#lang').onclick = () => { setLang(ar ? 'en' : 'ar'); location.reload(); };
  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    await pushOff();
    try { await call('logout'); } catch { /* already logged out */ }
    const wasAdmin = s.role === 'admin';
    toast('You logged out.'); leave(wasAdmin ? '#/admin' : '#/login');
  };
}

// true when the user chose to go on without an email, because this server can not send emails yet
const later = () => { try { return !!sessionStorage.getItem(publicPages.LATER); } catch { return true; } };

async function render() {
  closeModal();                                                               // an open window does not stay over the next page
  const { path, params } = parse();
  const route = ROUTES[path];
  const s = session.get();
  if (!route) { location.hash = '#/'; return; }
  if (route.role && (!s || s.role !== route.role)) {          // 2.2: each user sees only the pages of his role
    location.hash = s ? '#' + HOME[s.role] : (route.role === 'admin' ? '#/admin' : '#/login');
    return;
  }
  if (route.login && (!s || s.role === 'admin')) { location.hash = s ? '#' + HOME[s.role] : '#/login'; return; }
  if (path === '/admin' && s && s.role !== 'admin') {          // the admin link never lets a patient or pharmacist in:
    try { await call('logout'); } catch { /* already ended */ } // their session ends and the admin log in shows
    session.clear(); render(); return;
  }
  if (!route.role && s && ['/login', '/admin', '/register', '/'].includes(path)) { location.hash = '#' + HOME[s.role]; return; }
  if (route.role && s.needs_email && !later()) { location.hash = '#/email'; return; }
  drawHeader(path);
  const el = pagePlace($('#app'));
  el.innerHTML = '<div class="skel h1"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  try { await route.page(el, params); passwordToggles(el); drawBadges(s?.role); } catch (e) { if (!el.isConnected) return; el.innerHTML = `<div class="empty">${icon('warn', 30)}<strong>This page could not load</strong>${esc(plain(e))}</div>`; }
  if (el.isConnected) window.scrollTo(0, 0);
}

for (const [kind, of] of [['error', e => e.error ?? e.message], ['unhandledrejection', e => e.reason]]) {
  window.addEventListener(kind, e => { const x = of(e); if (x && x.constructor !== Error && !(x instanceof Left)) report('code ' + parse().path, `${x.name ?? ''}: ${x.message ?? x}`); });
}
startI18n();
worker();                                                                     // the offline page and the notifications
window.addEventListener('hashchange', render);
render();
