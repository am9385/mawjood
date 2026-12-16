// Router: one page per hash (#/patient/search ...). Each user type has its own pages and menu.
import { session, call } from './api.js';
import { $, esc, toast } from './ui.js';
import { icon } from './icons.js';
import * as publicPages from './pages/public.js';
import * as patient from './pages/patient.js';
import * as pharmacist from './pages/pharmacist.js';
import * as admin from './pages/admin.js';
import { notifications } from './pages/common.js';

const ROUTES = {
  '/': { page: publicPages.home },
  '/login': { page: publicPages.login },
  '/register': { page: publicPages.register },
  '/verify': { page: publicPages.verify },
  '/forgot': { page: publicPages.forgot },
  '/register-pharmacy': { page: publicPages.registerPharmacy },

  '/patient/search': { role: 'patient', page: patient.search },
  '/patient/reservations': { role: 'patient', page: patient.reservations },
  '/patient/alerts': { role: 'patient', page: patient.alerts },
  '/patient/notifications': { role: 'patient', page: notifications },

  '/pharmacist/requests': { role: 'pharmacist', page: pharmacist.requests },
  '/pharmacist/stock': { role: 'pharmacist', page: pharmacist.stock },
  '/pharmacist/upload': { role: 'pharmacist', page: pharmacist.upload },
  '/pharmacist/demand': { role: 'pharmacist', page: pharmacist.demand },
  '/pharmacist/notifications': { role: 'pharmacist', page: notifications },

  '/admin/pharmacies': { role: 'admin', page: admin.pharmacies },
  '/admin/catalog': { role: 'admin', page: admin.catalog },
  '/admin/reports': { role: 'admin', page: admin.reports },
  '/admin/shortage': { role: 'admin', page: admin.shortage },
};

const MENUS = {
  guest: [['/', 'Home', 'pin'], ['/register-pharmacy', 'For pharmacies', 'store'], ['/register', 'Create account', 'user'], ['/login', 'Log in', 'logout']],
  patient: [['/patient/search', 'Search', 'search'], ['/patient/reservations', 'Reservations', 'ticket'], ['/patient/alerts', 'Alerts', 'alarm'],
            ['/patient/notifications', 'Notifications', 'bell']],
  pharmacist: [['/pharmacist/requests', 'Reservations', 'inbox'], ['/pharmacist/stock', 'Stock', 'box'], ['/pharmacist/upload', 'Upload', 'upload'],
               ['/pharmacist/demand', 'Demand', 'chart'], ['/pharmacist/notifications', 'Notifications', 'bell']],
  admin: [['/admin/pharmacies', 'Pharmacies', 'store'], ['/admin/catalog', 'Catalog', 'pill'], ['/admin/reports', 'Reports', 'flag'],
          ['/admin/shortage', 'Shortage', 'file']],
};

export const HOME = { patient: '/patient/search', pharmacist: '/pharmacist/requests', admin: '/admin/pharmacies' };

function parse() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  return { path, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function drawHeader(path) {
  const s = session.get();
  const role = s?.role || 'guest';
  const menu = MENUS[role];
  document.body.classList.toggle('logged', !!s);
  const link = ([p, t, ic], withIcon) => `<a href="#${p}" class="${p === path ? 'active' : ''} ${p === '/login' ? 'cta' : ''}"
    ${p === path ? 'aria-current="page"' : ''}>${withIcon ? icon(ic, 22) : ''}<span>${t}</span></a>`;
  $('#nav').innerHTML = menu.map(m => link(m, false)).join('');
  $('#tabbar').innerHTML = s ? menu.map(m => link(m, true)).join('') : '';
  $('#userbox').innerHTML = s
    ? `<div class="who"><span class="avatar" aria-hidden="true">${esc((s.name || '?').trim()[0].toUpperCase())}</span>
        <span class="who-text"><b>${esc(s.name)}</b><span>${esc(s.role)}</span></span></div>
       <button class="ghost small" id="logout" title="Log out">${icon('logout', 17)}<span class="hide-sm">Log out</span></button>`
    : '';
  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    try { await call('logout'); } catch { /* already logged out */ }
    session.clear(); toast('You logged out.'); location.hash = '#/login';
  };
}

async function render() {
  const { path, params } = parse();
  const route = ROUTES[path];
  const s = session.get();
  if (!route) { location.hash = '#/'; return; }
  if (route.role && (!s || s.role !== route.role)) {          // 2.2: each user sees only the pages of his role
    location.hash = s ? '#' + HOME[s.role] : '#/login';
    return;
  }
  if (!route.role && s && ['/login', '/register', '/'].includes(path)) { location.hash = '#' + HOME[s.role]; return; }
  drawHeader(path);
  const el = $('#app');
  el.innerHTML = '<div class="skel h1"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  try { await route.page(el, params); } catch (e) { el.innerHTML = `<div class="empty">${icon('warn', 30)}<strong>This page could not load</strong>${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
