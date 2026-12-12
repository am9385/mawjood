// Router: one page per hash (#/patient/search ...). Each user type has its own pages and menu.
import { session, call } from './api.js';
import { $, esc, toast } from './ui.js';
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
  guest: [['/', 'Home'], ['/login', 'Log in'], ['/register', 'Create account'], ['/register-pharmacy', 'Register a pharmacy']],
  patient: [['/patient/search', 'Search'], ['/patient/reservations', 'My reservations'], ['/patient/alerts', 'My alerts'],
            ['/patient/notifications', 'Notifications']],
  pharmacist: [['/pharmacist/requests', 'Reservations'], ['/pharmacist/stock', 'Stock'], ['/pharmacist/upload', 'Upload file'],
               ['/pharmacist/demand', 'Local demand'], ['/pharmacist/notifications', 'Notifications']],
  admin: [['/admin/pharmacies', 'Pharmacies'], ['/admin/catalog', 'Catalog'], ['/admin/reports', 'Wrong-stock reports'],
          ['/admin/shortage', 'Shortage report']],
};

export const HOME = { patient: '/patient/search', pharmacist: '/pharmacist/requests', admin: '/admin/pharmacies' };

function parse() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  return { path, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function drawHeader(path) {
  const s = session.get();
  const menu = MENUS[s?.role || 'guest'];
  $('#nav').innerHTML = menu.map(([p, t]) => `<a href="#${p}" class="${p === path ? 'active' : ''}">${t}</a>`).join('');
  $('#userbox').innerHTML = s
    ? `<span>${esc(s.name)}</span><span class="role-tag">${esc(s.role)}</span><button class="ghost small" id="logout">Log out</button>`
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
  el.innerHTML = '<p class="muted">Loading...</p>';
  try { await route.page(el, params); } catch (e) { el.innerHTML = `<div class="card note">${esc(e.message)}</div>`; }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
render();
