/**
 * TÜZEN OTOMOTİV — HERKESE AÇIK MÜŞTERİ SİTESİ VE ARAÇ TAKİP İSTEMCİSİ
 */

const TR_MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function formatDateTr(iso) {
  const d = parseIsoDate(iso);
  if (!d) return '—';
  return `${d.getDate()} ${TR_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

function diffDays(fromIso, toIso) {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

function parseMoneyNumber(raw) {
  if (!raw) return 0;
  const digits = String(raw).replace(/[^\d]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

function getStatusMeta(statusText) {
  if (statusText === 'Ağır hasarlı inceleme') {
    return { textClass: 'status-heavy', dotClass: 'status-dot-heavy' };
  }
  if (statusText === 'Teslime hazır') {
    return { textClass: 'status-ready', dotClass: 'status-dot-ready' };
  }
  if (statusText === 'Teslim edildi') {
    return { textClass: 'status-delivered', dotClass: 'status-dot-delivered' };
  }
  return { textClass: '', dotClass: 'status-dot-workshop' };
}

function renderVehicleBlock(vehicle) {
  const todayIso = getTodayIso();
  const isFinal = vehicle.status === 'Teslime hazır' || vehicle.status === 'Teslim edildi';
  const delta = !isFinal && vehicle.delivery_date ? diffDays(todayIso, vehicle.delivery_date) : null;
  const isOverdue = delta !== null && delta < 0;

  const statusMeta = getStatusMeta(vehicle.status);
  const deliveryLabel = vehicle.status === 'Teslim edildi' ? 'Teslim tarihi' : 'Tahmini teslim tarihi';
  const deliveryText = vehicle.delivery_date
    ? (isOverdue
        ? `${formatDateTr(vehicle.delivery_date)} (${Math.abs(delta)} gün gecikti)`
        : formatDateTr(vehicle.delivery_date))
    : '—';

  const services = Array.isArray(vehicle.services) ? vehicle.services : [];
  const damages = Array.isArray(vehicle.damages) ? vehicle.damages : [];

  const servicesHtml = services.length === 0
    ? '<p class="empty-note">Kayıtlı işlem bulunmuyor.</p>'
    : `
      <table class="result-table">
        <thead>
          <tr>
            <th class="col-date">Tarih</th>
            <th>İşlem</th>
            <th class="col-state">Durum</th>
          </tr>
        </thead>
        <tbody>
          ${services.map(s => `
            <tr>
              <td class="col-date num">${escapeHtml(formatDateTr(s.date))}</td>
              <td>
                <div class="work-title">${escapeHtml(s.type)}</div>
                ${s.details ? `<div class="work-desc">${escapeHtml(s.details)}</div>` : ''}
              </td>
              <td class="col-state ${s.status === 'Tamamlandı' ? 'state-accent' : ''}">${escapeHtml(s.status)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

  const damagesHtml = damages.length === 0
    ? '<p class="empty-note">Kayıtlı hasar bulunmuyor.</p>'
    : `
      <table class="result-table">
        <thead>
          <tr>
            <th>Hasarlı bölge</th>
            <th class="col-severity">Derece</th>
            <th class="col-state">Durum</th>
          </tr>
        </thead>
        <tbody>
          ${damages.map(d => {
            const isRepaired = d.status === 'Onarıldı';
            const sevClass = !isRepaired && d.severity === 'Ağır' ? 'state-danger' : '';
            return `
              <tr>
                <td>${escapeHtml(d.part)}</td>
                <td class="col-severity ${sevClass}">${escapeHtml(d.severity)}</td>
                <td class="col-state ${isRepaired ? 'state-accent' : ''}">${escapeHtml(d.status)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;

  const dmgNum = parseMoneyNumber(vehicle.damage_total);
  const srvNum = parseMoneyNumber(vehicle.service_total);
  const grandNum = parseMoneyNumber(vehicle.grand_total);
  const hasOverlap = dmgNum + srvNum > grandNum;

  return `
    <article class="vehicle-block ${isOverdue ? 'is-overdue' : ''}">
      <div class="vehicle-head">
        <div class="vehicle-identity">
          <span class="plate-tag">${escapeHtml(vehicle.plate)}</span>
          <span class="vehicle-title">
            ${escapeHtml(vehicle.brand)} ${escapeHtml(vehicle.model)}
            <span class="vehicle-year num">${escapeHtml(vehicle.year)}</span>
          </span>
        </div>
        <span class="status-text ${statusMeta.textClass}">
          <span class="status-dot ${statusMeta.dotClass}"></span>
          ${escapeHtml(vehicle.status)}
        </span>
      </div>

      <div class="vehicle-dates">
        <div class="date-item">
          <span>Giriş tarihi</span>
          <strong class="num">${escapeHtml(formatDateTr(vehicle.intake_date))}</strong>
        </div>
        <div class="date-item">
          <span>${escapeHtml(deliveryLabel)}</span>
          <strong class="num ${isOverdue ? 'date-overdue' : ''}">${escapeHtml(deliveryText)}</strong>
        </div>
      </div>

      <div class="sub-block">
        <h3>Yapılan işler</h3>
        ${servicesHtml}
      </div>

      <div class="sub-block">
        <h3>Hasar kalemleri</h3>
        ${damagesHtml}
      </div>

      <div class="cost-box">
        <div class="cost-line">
          <span>Hasar toplamı</span>
          <span class="num">${escapeHtml(vehicle.damage_total)}</span>
        </div>
        <div class="cost-line">
          <span>Bakım toplamı</span>
          <span class="num">${escapeHtml(vehicle.service_total)}</span>
        </div>
        <div class="cost-line cost-line-total">
          <span>Genel toplam</span>
          <span class="num">${escapeHtml(vehicle.grand_total)}</span>
        </div>
        ${hasOverlap ? '<p class="cost-note">Hasar tahmini ile eşleşen bakım kalemleri genel toplamda tek kez sayılmıştır.</p>' : ''}
      </div>
    </article>
  `;
}

async function runTrackQuery(rawCode) {
  const statusEl = document.getElementById('track-status');
  const resultsEl = document.getElementById('track-results');
  const submitBtn = document.getElementById('track-submit-btn');

  const code = String(rawCode || '').trim();
  if (!code) {
    statusEl.textContent = 'Lütfen takip numaranızı girin.';
    statusEl.className = 'track-status is-error';
    resultsEl.innerHTML = '';
    return;
  }

  statusEl.textContent = 'Sorgulanıyor…';
  statusEl.className = 'track-status';
  resultsEl.innerHTML = '';
  submitBtn.disabled = true;

  try {
    const res = await fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      statusEl.textContent = data.error || 'Takip numarası bulunamadı.';
      statusEl.className = 'track-status is-error';
      return;
    }

    statusEl.textContent = '';
    statusEl.className = 'track-status';

    const vehicles = Array.isArray(data.vehicles) ? data.vehicles : [];
    resultsEl.innerHTML = `
      <div class="customer-greeting">${escapeHtml(data.customer)}</div>
      ${vehicles.map(renderVehicleBlock).join('')}
    `;
  } catch {
    statusEl.textContent = 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.';
    statusEl.className = 'track-status is-error';
  } finally {
    submitBtn.disabled = false;
  }
}

// ---------------- AÇILIŞ EKRANI VE KAYDIRMA GEÇİŞLERİ ----------------

function initIntroSplash(skipImmediately) {
  const splash = document.getElementById('intro-splash');
  if (!splash) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (skipImmediately || prefersReduced) {
    splash.classList.add('is-hidden');
    return;
  }

  setTimeout(() => {
    splash.classList.add('is-leaving');
    setTimeout(() => splash.classList.add('is-hidden'), 500);
  }, 850);
}

function initScrollReveal() {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('js-ready');
  const items = document.querySelectorAll('.reveal');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const delay = Number(entry.target.dataset.delay || 0);
      if (delay > 0) {
        entry.target.style.transitionDelay = `${delay}ms`;
      }
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  items.forEach(el => observer.observe(el));
}

function initScrollProgressAndNav() {
  const bar = document.getElementById('scroll-progress-bar');
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[data-section]'));
  const sections = navLinks
    .map(link => document.getElementById(link.dataset.section))
    .filter(Boolean);

  function onScroll() {
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    if (bar) bar.style.transform = `scaleX(${ratio})`;

    const probeY = window.scrollY + 140;
    let activeId = '';
    [...sections]
      .sort((a, b) => a.offsetTop - b.offsetTop)
      .forEach(sec => {
        if (sec.offsetTop <= probeY) activeId = sec.id;
      });
    navLinks.forEach(link => {
      link.classList.toggle('is-active', link.dataset.section === activeId);
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function initMobileNav() {
  const toggleBtn = document.getElementById('nav-toggle');
  const nav = document.getElementById('site-nav');
  if (!toggleBtn || !nav) return;

  function closeMenu() {
    nav.classList.remove('is-open');
    toggleBtn.classList.remove('is-open');
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-label', 'Menüyü aç');
  }

  toggleBtn.addEventListener('click', () => {
    const opening = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', opening);
    toggleBtn.classList.toggle('is-open', opening);
    toggleBtn.setAttribute('aria-expanded', String(opening));
    toggleBtn.setAttribute('aria-label', opening ? 'Menüyü kapat' : 'Menüyü aç');
  });

  nav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', closeMenu);
  });

  document.addEventListener('click', (e) => {
    if (!nav.classList.contains('is-open')) return;
    if (!nav.contains(e.target) && !toggleBtn.contains(e.target)) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('track-form');
  const input = document.getElementById('track-code-input');
  const params = new URLSearchParams(window.location.search);
  const urlCode = (params.get('takip') || '').trim();

  initIntroSplash(Boolean(urlCode));
  initMobileNav();
  initScrollReveal();
  initScrollProgressAndNav();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runTrackQuery(input.value);
  });

  // SMS bağlantısı ?takip=KOD ile açıldıysa kutuyu doldur, sorgula ve ilgili bölüme kaydır
  if (urlCode) {
    input.value = urlCode;
    const section = document.getElementById('arac-sorgula');
    if (section) {
      section.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    runTrackQuery(urlCode);
  }
});
