/**
 * TÜZEN OTOMOTİV — UYGULAMA MANTIĞI (VANILLA JS)
 */

// Uygulama genel durumu
let allVehicles = [];
let currentFilter = 'ALL';
let currentSearch = '';
let selectedVehicleId = null;
let currentCustomerSearch = '';
let currentCustomerFilter = 'ALL';
let currentHistorySearch = '';
let activeDialogResolver = null;

// Sayfalama ayarları (sayfa başına 15 kayıt)
const PAGE_SIZE = 15;
const pageState = {
  workshop: 1,
  customers: 1,
  history: 1
};

// Sütun sıralama durumları (workshop varsayılanında gecikenler en üstte)
const sortState = {
  workshop: { key: null, dir: 'asc' },
  customers: { key: 'name', dir: 'asc' },
  history: { key: 'delivery', dir: 'desc' }
};

const TR_MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

// XSS güvenliği için metin kaçışı
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Bugünün ISO tarihini (YYYY-AA-GG) döndürür
function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getOffsetIso(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ISO tarih metnini yerel öğlen saatli Date nesnesine çevirir
function parseDateToObj(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]), 12, 0, 0);
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseDateTs(value) {
  const d = parseDateToObj(value);
  return d ? d.getTime() : 0;
}

function diffDays(fromIso, toIso) {
  const a = parseDateToObj(fromIso);
  const b = parseDateToObj(toIso);
  if (!a || !b) return null;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((b.getTime() - a.getTime()) / msPerDay);
}

// Tarihi "1 Ara 2026" biçiminde Türkçe gösterir
function formatShortDate(value, includeYear = false) {
  const d = parseDateToObj(value);
  if (!d) return '—';
  const currentYear = new Date().getFullYear();
  const day = d.getDate();
  const month = TR_MONTHS_SHORT[d.getMonth()];
  if (includeYear || d.getFullYear() !== currentYear) {
    return `${day} ${month} ${d.getFullYear()}`;
  }
  return `${day} ${month}`;
}

// Metinden sayısal para tutarını çıkarır
function parseMoneyNumber(raw) {
  if (raw === null || raw === undefined) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  const cleaned = text.replace(/₺/g, '').replace(/\s+/g, '').trim();
  if (!/^\d[\d.,]*$/.test(cleaned)) return 0;
  const num = Number(cleaned.replace(/[.,]/g, ''));
  return Number.isFinite(num) && num > 0 ? num : 0;
}

// Para tutarını Türkçe binlik ayraç + ₺ biçiminde döndürür
function formatMoney(raw) {
  const num = parseMoneyNumber(raw);
  if (num <= 0) return '—';
  return `${num.toLocaleString('tr-TR')} ₺`;
}

function formatMoneyZero(num) {
  return `${Math.max(0, Math.round(num || 0)).toLocaleString('tr-TR')} ₺`;
}

// Minimal TR plaka görünümü (solunda mavi şerit, monospace yazı)
function renderPlateTag(plate) {
  return `<span class="plate-tag">${escapeHtml(plate)}</span>`;
}

// Durum sütunu için küçük renkli nokta + metin
function renderStatusHtml(status) {
  if (status === 'Agir Hasarli') {
    return '<span class="status-text status-heavy"><span class="status-dot status-dot-heavy"></span>Ağır hasarlı</span>';
  }
  if (status === 'Musait') {
    return '<span class="status-text status-ready"><span class="status-dot status-dot-ready"></span>Teslime hazır</span>';
  }
  return '<span class="status-text status-workshop"><span class="status-dot status-dot-workshop"></span>Atölyede</span>';
}

function isVehicleOverdue(vehicle, todayIso = getTodayIso()) {
  if (!vehicle || vehicle.status === 'Musait' || vehicle.status === 'Teslim Edildi') return false;
  const due = vehicle.delivery_date;
  if (!due) return false;
  const delta = diffDays(todayIso, due);
  return delta !== null && delta < 0;
}

function getWorkshopDays(vehicle, todayIso = getTodayIso()) {
  if (!vehicle || vehicle.status === 'Musait' || vehicle.status === 'Teslim Edildi') return null;
  const start = vehicle.intake_date || vehicle.created_at;
  if (!start) return null;
  const delta = diffDays(start, todayIso);
  if (delta === null) return null;
  return Math.max(1, delta + 1);
}

function getStatusLabel(status) {
  if (status === 'Musait') return 'Teslime hazır';
  if (status === 'Agir Hasarli') return 'Ağır hasarlı';
  if (status === 'Teslim Edildi') return 'Teslim edildi';
  return 'Atölyede';
}

function getWorkshopVehicles() {
  return allVehicles.filter(v => v.status !== 'Teslim Edildi');
}

function getPrimaryWork(vehicle) {
  const services = Array.isArray(vehicle.services) ? [...vehicle.services] : [];
  services.sort((a, b) => (parseDateTs(b.date) - parseDateTs(a.date)) || (b.id - a.id));

  const ongoingService = services.find(s => s.status !== 'Tamamlandı');
  if (ongoingService) return ongoingService.type;

  const activeDamage = (vehicle.damages || []).find(d => d.status === 'Aktif');
  if (activeDamage) return activeDamage.part;

  if (services.length > 0) return services[0].type;
  return '—';
}

// Hasar tahmini ile servis tutarı arasındaki mükerrerliği kontrol ederek toplamları hesaplar
function calculateVehicleCosts(vehicle) {
  const dmgAmounts = (vehicle.damages || []).map(d => parseMoneyNumber(d.cost_estimate)).filter(n => n > 0);
  const srvAmounts = (vehicle.services || []).map(s => parseMoneyNumber(s.cost)).filter(n => n > 0);

  const damageTotal = dmgAmounts.reduce((sum, n) => sum + n, 0);
  const serviceTotal = srvAmounts.reduce((sum, n) => sum + n, 0);

  // Aynı işin tahmini hasar tutarı ile servis faturasını bire bir eşleyip çift sayımı önler
  const remainingServices = [...srvAmounts];
  let unmatchedDamageTotal = 0;
  let overlapCount = 0;

  dmgAmounts.forEach(amt => {
    const matchIdx = remainingServices.indexOf(amt);
    if (matchIdx !== -1) {
      remainingServices.splice(matchIdx, 1);
      overlapCount++;
    } else {
      unmatchedDamageTotal += amt;
    }
  });

  const grandTotal = serviceTotal + unmatchedDamageTotal;
  return { damageTotal, serviceTotal, grandTotal, hasOverlap: overlapCount > 0 };
}

// ---------------- BAŞLATMA ----------------
document.addEventListener('DOMContentLoaded', () => {
  loadVehiclesFromDatabase();
  initCarCatalog();

  if (window.location.hash === '#customers') {
    switchView('customers');
  } else if (window.location.hash === '#history') {
    switchView('history');
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('app-dialog-modal').classList.contains('open')) {
        closeAppDialog(false);
      } else if (document.getElementById('detail-modal').classList.contains('open')) {
        closeDetailModal();
      } else if (document.getElementById('add-modal').classList.contains('open')) {
        closeAddModal();
      }
    }
  });
});

function handleBackdropClick(event, closeFn) {
  if (event.target === event.currentTarget) {
    closeFn(false);
  }
}

// ---------------- GÖRÜNÜM GEÇİŞİ ----------------
function switchView(viewName, event) {
  if (event) event.preventDefault();

  document.querySelectorAll('.topnav .nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.view === viewName);
  });

  const views = {
    workshop: document.getElementById('view-workshop'),
    customers: document.getElementById('view-customers'),
    history: document.getElementById('view-history')
  };

  Object.entries(views).forEach(([key, el]) => {
    if (el) el.style.display = key === viewName ? 'block' : 'none';
  });

  if (viewName === 'customers') {
    renderCustomers();
    window.history.replaceState(null, '', '#customers');
  } else if (viewName === 'history') {
    renderHistory();
    window.history.replaceState(null, '', '#history');
  } else {
    renderWorkshopTable();
    window.history.replaceState(null, '', '#workshop');
  }
}

// ---------------- OTURUM YARDIMCISI & VERİ YÜKLEME ----------------
async function adminFetch(url, options = {}) {
  const response = await fetch(url, options);
  if (response.status === 401) {
    window.location.href = '/yonetim/giris';
    throw new Error('Oturum süresi doldu.');
  }
  return response;
}

async function logoutAdmin() {
  try {
    await fetch('/api/admin/logout', { method: 'POST' });
  } finally {
    window.location.href = '/yonetim/giris';
  }
}

async function loadVehiclesFromDatabase() {
  try {
    const response = await adminFetch('/api/admin/vehicles');
    if (!response.ok) throw new Error('Veritabanı bağlantısı kurulamadı');
    allVehicles = await response.json();
    renderAll();
  } catch (error) {
    console.error('Veri çekme hatası:', error);
    showToast('Veriler yüklenirken hata oluştu.', 'danger');
  }
}

function renderAll() {
  renderSummaryCounts();
  renderWorkshopTable();
  renderCustomers();
  renderHistory();
}

// ---------------- ORTAK SIRALAMA VE SAYFALAMA ----------------
function toggleSort(tableKey, key) {
  const state = sortState[tableKey];
  if (!state) return;

  if (state.key === key) {
    if (state.dir === 'asc') {
      state.dir = 'desc';
    } else if (tableKey === 'workshop') {
      // Atölyede üçüncü tıklamada geciken öncelikli varsayılan düzene döner
      state.key = null;
      state.dir = 'asc';
    } else {
      state.dir = 'asc';
    }
  } else {
    state.key = key;
    state.dir = (key === 'delivery' && tableKey === 'history') ? 'desc' : 'asc';
  }

  // Sıralama değişince ilk sayfaya dön
  pageState[tableKey] = 1;
  updateSortIndicators(tableKey);

  if (tableKey === 'workshop') renderWorkshopTable();
  else if (tableKey === 'customers') renderCustomers();
  else if (tableKey === 'history') renderHistory();
}

function updateSortIndicators(tableKey) {
  const state = sortState[tableKey];
  document.querySelectorAll(`th[data-sort-table="${tableKey}"]`).forEach(th => {
    const isMatch = state.key && th.dataset.sortKey === state.key;
    th.classList.toggle('sort-active', Boolean(isMatch));
    const ind = th.querySelector('.sort-ind');
    if (ind) ind.textContent = isMatch ? (state.dir === 'asc' ? '↑' : '↓') : '';
  });
}

function changePage(tableKey, nextPage) {
  pageState[tableKey] = nextPage;
  if (tableKey === 'workshop') renderWorkshopTable();
  else if (tableKey === 'customers') renderCustomers();
  else if (tableKey === 'history') renderHistory();
}

// Ortak sayfalama çubuğunu çizer
function renderPagination(containerId, tableKey, totalItems) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (totalItems === 0) {
    container.innerHTML = '';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  if (pageState[tableKey] > totalPages) pageState[tableKey] = totalPages;
  if (pageState[tableKey] < 1) pageState[tableKey] = 1;

  const current = pageState[tableKey];
  const startIdx = (current - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(totalItems, current * PAGE_SIZE);

  container.innerHTML = `
    <span class="pagination-info">${startIdx}–${endIdx} / ${totalItems} kayıt</span>
    <div class="pagination-controls">
      <button type="button" class="btn btn-secondary btn-sm" ${current <= 1 ? 'disabled' : ''} onclick="changePage('${tableKey}', ${current - 1})">Önceki</button>
      <span class="pagination-page">Sayfa ${current} / ${totalPages}</span>
      <button type="button" class="btn btn-secondary btn-sm" ${current >= totalPages ? 'disabled' : ''} onclick="changePage('${tableKey}', ${current + 1})">Sonraki</button>
    </div>
  `;
}

// ---------------- 1. ANA EKRAN: ÖZET & TABLO ----------------
function renderSummaryCounts() {
  const todayIso = getTodayIso();
  const workshopList = getWorkshopVehicles();
  const total = workshopList.length;
  const maintenance = workshopList.filter(v => v.status === 'Bakimda').length;
  const heavy = workshopList.filter(v => v.status === 'Agir Hasarli').length;
  const ready = workshopList.filter(v => v.status === 'Musait').length;
  const overdue = workshopList.filter(v => isVehicleOverdue(v, todayIso)).length;

  document.getElementById('sum-all').textContent = total;
  document.getElementById('sum-maintenance').textContent = maintenance;
  document.getElementById('sum-heavy').textContent = heavy;
  document.getElementById('sum-ready').textContent = ready;

  const overdueSep = document.getElementById('sum-overdue-sep');
  const overdueBtn = document.getElementById('sum-overdue-btn');
  const overdueCount = document.getElementById('sum-overdue');
  if (overdueCount) overdueCount.textContent = overdue;
  if (overdueSep && overdueBtn) {
    const show = overdue > 0;
    overdueSep.style.display = show ? 'inline' : 'none';
    overdueBtn.style.display = show ? 'inline-flex' : 'none';
    if (!show && currentFilter === 'OVERDUE') {
      setFilter('ALL');
    }
  }
}

// Atölye tablosunu varsayılan (geciken üstte) veya seçili sütuna göre sıralar
function sortWorkshopVehicles(list, todayIso) {
  const { key, dir } = sortState.workshop;
  const mult = dir === 'asc' ? 1 : -1;

  if (key) {
    const statusOrder = { 'Agir Hasarli': 0, 'Bakimda': 1, 'Musait': 2 };
    return [...list].sort((a, b) => {
      if (key === 'plate') return a.plate.localeCompare(b.plate, 'tr') * mult;
      if (key === 'vehicle') return `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`, 'tr') * mult;
      if (key === 'customer') return a.customer.localeCompare(b.customer, 'tr') * mult;
      if (key === 'status') return ((statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9)) * mult;
      if (key === 'days') {
        const da = getWorkshopDays(a, todayIso) ?? -1;
        const db = getWorkshopDays(b, todayIso) ?? -1;
        return (da - db) * mult;
      }
      if (key === 'delivery') {
        const ta = parseDateTs(a.delivery_date) || 0;
        const tb = parseDateTs(b.delivery_date) || 0;
        return (ta - tb) * mult;
      }
      return 0;
    });
  }

  // Varsayılan öncelik: gecikenler en üstte, sonra en yakın teslim tarihi, sonra teslime hazırlar
  return [...list].sort((a, b) => {
    const aActive = a.status !== 'Musait';
    const bActive = b.status !== 'Musait';
    if (aActive !== bActive) return aActive ? -1 : 1;

    if (aActive && bActive) {
      const aOverdue = isVehicleOverdue(a, todayIso);
      const bOverdue = isVehicleOverdue(b, todayIso);
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

      const aDue = parseDateTs(a.delivery_date) || Number.MAX_SAFE_INTEGER;
      const bDue = parseDateTs(b.delivery_date) || Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;

      const aHeavy = a.status === 'Agir Hasarli' ? 0 : 1;
      const bHeavy = b.status === 'Agir Hasarli' ? 0 : 1;
      if (aHeavy !== bHeavy) return aHeavy - bHeavy;

      return (parseDateTs(a.intake_date || a.created_at)) - (parseDateTs(b.intake_date || b.created_at));
    }

    const aDue = parseDateTs(a.delivery_date || a.intake_date);
    const bDue = parseDateTs(b.delivery_date || b.intake_date);
    return (bDue - aDue) || (b.id - a.id);
  });
}

function renderDeliveryCell(vehicle, todayIso) {
  const due = vehicle.delivery_date;
  if (!due) return '<span class="due-muted">—</span>';

  if (vehicle.status === 'Musait') {
    return `<span class="due-muted">${escapeHtml(formatShortDate(due))}</span>`;
  }

  const delta = diffDays(todayIso, due);
  if (delta === null) return `<span class="due-muted">${escapeHtml(due)}</span>`;

  if (delta < 0) {
    const lateDays = Math.abs(delta);
    return `<span class="due-overdue">${escapeHtml(formatShortDate(due))} (${lateDays} gün gecikti)</span>`;
  }
  if (delta === 0) return '<span class="due-today">Bugün</span>';
  if (delta === 1) return 'Yarın';
  return escapeHtml(formatShortDate(due));
}

function renderWorkshopTable() {
  const tbody = document.getElementById('vehicles-tbody');
  if (!tbody) return;

  updateSortIndicators('workshop');

  const todayIso = getTodayIso();
  const q = currentSearch.trim().toLowerCase();
  const workshopList = getWorkshopVehicles();

  const filtered = workshopList.filter(v => {
    let matchesFilter = true;
    if (currentFilter === 'OVERDUE') {
      matchesFilter = isVehicleOverdue(v, todayIso);
    } else if (currentFilter !== 'ALL') {
      matchesFilter = v.status === currentFilter;
    }

    if (!matchesFilter) return false;
    if (!q) return true;

    const work = getPrimaryWork(v).toLowerCase();
    return (
      v.plate.toLowerCase().includes(q) ||
      v.brand.toLowerCase().includes(q) ||
      v.model.toLowerCase().includes(q) ||
      v.customer.toLowerCase().includes(q) ||
      v.phone.includes(q) ||
      work.includes(q)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Eşleşen araç kaydı bulunamadı.</td></tr>';
    renderPagination('workshop-pagination', 'workshop', 0);
    return;
  }

  const sorted = sortWorkshopVehicles(filtered, todayIso);

  // Mevcut sayfayı hesapla ve sadece ilgili 15 kaydı dilimle
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (pageState.workshop > totalPages) pageState.workshop = totalPages;
  const start = (pageState.workshop - 1) * PAGE_SIZE;
  const pageItems = sorted.slice(start, start + PAGE_SIZE);

  tbody.innerHTML = pageItems.map(v => {
    const overdue = isVehicleOverdue(v, todayIso);
    const days = getWorkshopDays(v, todayIso);
    const daysText = days !== null ? `${days}. gün` : '—';
    const work = getPrimaryWork(v);

    const deliverActionHtml = v.status === 'Musait'
      ? `<button type="button" class="btn-deliver" onclick="event.stopPropagation(); confirmDeliverVehicle(${v.id})">Teslim et</button>`
      : '';

    return `
      <tr class="row-clickable ${overdue ? 'row-overdue' : ''}" onclick="openVehicleDetail(${v.id})">
        <td class="plate-cell" data-label="Plaka">${renderPlateTag(v.plate)}</td>
        <td class="vehicle-cell" data-label="Araç">
          <span class="vehicle-name">${escapeHtml(v.brand)} ${escapeHtml(v.model)}</span>
          <span class="vehicle-year">${escapeHtml(v.year)}</span>
        </td>
        <td data-label="Müşteri" title="${escapeHtml(v.customer)}">${escapeHtml(v.customer)}</td>
        <td class="work-cell ${work === '—' ? 'work-muted' : ''}" data-label="Yapılan iş">${escapeHtml(work)}</td>
        <td data-label="Durum">${renderStatusHtml(v.status)}</td>
        <td class="num" data-label="Atölyede">${escapeHtml(daysText)}</td>
        <td class="num" data-label="Teslim tarihi">${renderDeliveryCell(v, todayIso)}</td>
        <td class="action-col">${deliverActionHtml}</td>
      </tr>
    `;
  }).join('');

  renderPagination('workshop-pagination', 'workshop', sorted.length);
}

// Arama veya filtre değiştiğinde sayfa numarasını otomatik 1'e sıfırlar
function handleSearch() {
  const input = document.getElementById('search-input');
  currentSearch = input ? input.value : '';
  pageState.workshop = 1;
  renderWorkshopTable();
}

function setFilter(filterType) {
  currentFilter = filterType;
  pageState.workshop = 1;
  document.querySelectorAll('[data-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === filterType);
  });
  renderWorkshopTable();
}

// ---------------- 2. MÜŞTERİLER ----------------
function getGroupedCustomers() {
  const map = new Map();
  allVehicles.forEach(v => {
    const name = (v.customer || 'İsimsiz Müşteri').trim();
    const phone = (v.phone || '').trim();
    const key = name.toLowerCase();

    if (!map.has(key)) {
      map.set(key, { name, phone: phone || '—', vehicles: [] });
    }
    map.get(key).vehicles.push(v);
  });
  return Array.from(map.values());
}

function renderCustomers() {
  const tbody = document.getElementById('customers-tbody');
  const allGrouped = getGroupedCustomers();

  updateSortIndicators('customers');

  const activeCount = allGrouped.filter(c => c.vehicles.some(v => v.status === 'Bakimda' || v.status === 'Agir Hasarli')).length;
  const multiCount = allGrouped.filter(c => c.vehicles.length > 1).length;

  document.getElementById('cust-count-all').textContent = allGrouped.length;
  document.getElementById('cust-count-active').textContent = activeCount;
  document.getElementById('cust-count-multi').textContent = multiCount;

  if (!tbody) return;

  let filtered = allGrouped;
  if (currentCustomerFilter === 'WITH_ACTIVE') {
    filtered = filtered.filter(c => c.vehicles.some(v => v.status === 'Bakimda' || v.status === 'Agir Hasarli'));
  } else if (currentCustomerFilter === 'MULTI') {
    filtered = filtered.filter(c => c.vehicles.length > 1);
  }

  if (currentCustomerSearch) {
    const q = currentCustomerSearch.toLowerCase();
    filtered = filtered.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.vehicles.some(v => v.plate.toLowerCase().includes(q))
    );
  }

  // Sıralama
  const { key, dir } = sortState.customers;
  const mult = dir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (key === 'count') return ((a.vehicles.length - b.vehicles.length) * mult) || a.name.localeCompare(b.name, 'tr');
    return a.name.localeCompare(b.name, 'tr') * mult;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">Eşleşen müşteri bulunamadı.</td></tr>';
    renderPagination('customers-pagination', 'customers', 0);
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (pageState.customers > totalPages) pageState.customers = totalPages;
  const start = (pageState.customers - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  tbody.innerHTML = pageItems.map(c => {
    const linksHtml = c.vehicles.map(v => {
      const heavyClass = v.status === 'Agir Hasarli' ? 'is-heavy' : '';
      const deliveredTag = v.status === 'Teslim Edildi' ? '<span class="delivered-tag">Teslim edildi</span>' : '';
      return `
        <span>
          <button type="button" class="inline-vehicle-link ${heavyClass}" onclick="openVehicleDetail(${v.id})">
            ${escapeHtml(v.plate)} (${escapeHtml(v.brand)} ${escapeHtml(v.model)})
          </button>${deliveredTag}
        </span>
      `;
    }).join('');

    return `
      <tr>
        <td data-label="Müşteri" style="font-weight: 600;">${escapeHtml(c.name)}</td>
        <td class="num" data-label="Telefon" style="color: var(--text-muted);">${escapeHtml(c.phone)}</td>
        <td data-label="Araçlar"><div class="customer-vehicles-inline">${linksHtml}</div></td>
        <td class="num" data-label="Araç sayısı">${c.vehicles.length} araç</td>
      </tr>
    `;
  }).join('');

  renderPagination('customers-pagination', 'customers', filtered.length);
}

function handleCustomerSearch() {
  const input = document.getElementById('customer-search-input');
  currentCustomerSearch = input ? input.value.trim() : '';
  pageState.customers = 1;
  renderCustomers();
}

function setCustomerFilter(filterType) {
  currentCustomerFilter = filterType;
  pageState.customers = 1;
  document.querySelectorAll('[data-cust-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.custFilter === filterType);
  });
  renderCustomers();
}

// ---------------- 3. SERVİS GEÇMİŞİ (TESLİM EDİLEN ARAÇLAR) ----------------
function getDeliveredWorkSummary(vehicle) {
  const services = Array.isArray(vehicle.services) ? [...vehicle.services] : [];
  services.sort((a, b) => (parseDateTs(b.date) - parseDateTs(a.date)) || (b.id - a.id));

  const ignoreTypes = new Set(['araç teslimi', 'araç servis kabulü', 'hasar onarımı ve teslim öncesi kontrol']);
  const realJobs = services.filter(s => !ignoreTypes.has((s.type || '').trim().toLowerCase()));

  if (realJobs.length > 0) {
    const unique = [];
    realJobs.forEach(j => {
      if (!unique.includes(j.type)) unique.push(j.type);
    });
    return unique.slice(0, 2).join(', ');
  }

  const repairedDamage = (vehicle.damages || []).find(d => d.part);
  if (repairedDamage) return repairedDamage.part;

  const fallback = services.find(s => (s.type || '').trim().toLowerCase() !== 'araç teslimi');
  return fallback ? fallback.type : 'Araç teslimi';
}

function getDeliverySortKey(vehicle) {
  const deliveryRecord = (vehicle.services || [])
    .filter(s => (s.type || '').trim().toLowerCase() === 'araç teslimi')
    .sort((a, b) => b.id - a.id)[0];

  const dateStr = (deliveryRecord && deliveryRecord.date) || vehicle.delivery_date || vehicle.intake_date || vehicle.created_at;
  return {
    dateStr,
    ts: parseDateTs(dateStr),
    orderId: deliveryRecord ? deliveryRecord.id : vehicle.id
  };
}

function renderHistory() {
  const tbody = document.getElementById('history-tbody');
  if (!tbody) return;

  updateSortIndicators('history');

  const delivered = allVehicles
    .filter(v => v.status === 'Teslim Edildi')
    .map(v => {
      const sortInfo = getDeliverySortKey(v);
      const costs = calculateVehicleCosts(v);
      return {
        vehicle: v,
        work: getDeliveredWorkSummary(v),
        costNum: costs.grandTotal,
        cost: costs.grandTotal > 0 ? formatMoneyZero(costs.grandTotal) : '—',
        deliveryDate: sortInfo.dateStr,
        deliveryTs: sortInfo.ts,
        orderId: sortInfo.orderId
      };
    });

  const countEl = document.getElementById('hist-count-delivered');
  if (countEl) countEl.textContent = delivered.length;

  let filtered = delivered;
  if (currentHistorySearch) {
    const q = currentHistorySearch.toLowerCase();
    filtered = filtered.filter(item =>
      item.vehicle.plate.toLowerCase().includes(q) ||
      item.vehicle.customer.toLowerCase().includes(q)
    );
  }

  // Seçili sütuna göre sırala (varsayılan: teslim tarihi en yeniden eskiye)
  const { key, dir } = sortState.history;
  const mult = dir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (key === 'plate') return a.vehicle.plate.localeCompare(b.vehicle.plate, 'tr') * mult;
    if (key === 'customer') return a.vehicle.customer.localeCompare(b.vehicle.customer, 'tr') * mult;
    if (key === 'cost') return (a.costNum - b.costNum) * mult;
    return ((a.deliveryTs - b.deliveryTs) * mult) || ((a.orderId - b.orderId) * mult);
  });

  if (filtered.length === 0) {
    const emptyMsg = delivered.length === 0
      ? 'Henüz teslim edilen araç bulunmuyor.'
      : 'Aramaya uygun teslim kaydı bulunamadı.';
    tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">${emptyMsg}</td></tr>`;
    renderPagination('history-pagination', 'history', 0);
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (pageState.history > totalPages) pageState.history = totalPages;
  const start = (pageState.history - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  tbody.innerHTML = pageItems.map(item => {
    const v = item.vehicle;
    return `
      <tr class="row-clickable" onclick="openVehicleDetail(${v.id})">
        <td class="plate-cell" data-label="Plaka">${renderPlateTag(v.plate)}</td>
        <td data-label="Müşteri">${escapeHtml(v.customer)}</td>
        <td class="work-cell" data-label="Yapılan iş">${escapeHtml(item.work)}</td>
        <td class="num" data-label="Tutar" style="font-weight: ${item.cost === '—' ? '400' : '600'}; color: ${item.cost === '—' ? 'var(--text-muted)' : 'var(--text)'};">${escapeHtml(item.cost)}</td>
        <td class="num" data-label="Teslim tarihi" style="color: var(--text-muted);">${escapeHtml(formatShortDate(item.deliveryDate, true))}</td>
      </tr>
    `;
  }).join('');

  renderPagination('history-pagination', 'history', filtered.length);
}

function handleHistorySearch() {
  const input = document.getElementById('history-search-input');
  currentHistorySearch = input ? input.value.trim() : '';
  pageState.history = 1;
  renderHistory();
}

// ---------------- 4. ARAÇ DETAY MODALI, TÜRKÇE TARİHLER & MALİYET ÖZETİ ----------------
function updateDetailDateHints() {
  const intakeVal = document.getElementById('detail-intake-date').value;
  const deliveryVal = document.getElementById('detail-delivery-date').value;
  document.getElementById('detail-intake-text').textContent = formatShortDate(intakeVal, true);
  document.getElementById('detail-delivery-text').textContent = formatShortDate(deliveryVal, true);
}

function updateAddDateHints() {
  const intakeVal = document.getElementById('add-intake-date').value;
  const deliveryVal = document.getElementById('add-delivery-date').value;
  document.getElementById('add-intake-text').textContent = formatShortDate(intakeVal, true);
  document.getElementById('add-delivery-text').textContent = formatShortDate(deliveryVal, true);
}

function openVehicleDetail(id) {
  const vehicle = allVehicles.find(v => v.id === id);
  if (!vehicle) return;

  selectedVehicleId = id;
  const todayIso = getTodayIso();

  document.getElementById('detail-plate').textContent = vehicle.plate;
  document.getElementById('detail-vehicle-title').textContent = `${vehicle.brand} ${vehicle.model}`;

  const statusSelect = document.getElementById('detail-status-select');
  statusSelect.value = vehicle.status;

  document.getElementById('detail-intake-date').value = vehicle.intake_date || vehicle.created_at || '';
  document.getElementById('detail-delivery-date').value = vehicle.delivery_date || '';
  updateDetailDateHints();

  const days = getWorkshopDays(vehicle, todayIso);
  const daysEl = document.getElementById('detail-days-label');
  if (vehicle.status === 'Teslim Edildi') {
    daysEl.textContent = vehicle.delivery_date
      ? `Teslim edildi (${formatShortDate(vehicle.delivery_date, true)})`
      : 'Teslim edildi';
    daysEl.style.color = 'var(--text-muted)';
  } else if (days !== null) {
    const overdue = isVehicleOverdue(vehicle, todayIso);
    const lateDelta = vehicle.delivery_date ? diffDays(todayIso, vehicle.delivery_date) : null;
    daysEl.textContent = overdue && lateDelta < 0
      ? `${days}. gün (${Math.abs(lateDelta)} gün gecikti)`
      : `${days}. gün`;
    daysEl.style.color = overdue ? 'var(--danger)' : 'var(--text)';
  } else {
    daysEl.textContent = 'Teslime hazır';
    daysEl.style.color = 'var(--accent)';
  }

  const deliverBtn = document.getElementById('detail-deliver-btn');
  if (deliverBtn) {
    deliverBtn.style.display = vehicle.status === 'Musait' ? 'inline-flex' : 'none';
  }

  document.getElementById('spec-customer').textContent = vehicle.customer;
  document.getElementById('spec-phone').textContent = vehicle.phone;
  document.getElementById('spec-year').textContent = vehicle.year;
  document.getElementById('spec-km').textContent = vehicle.mileage;
  document.getElementById('spec-fuel').textContent = `${vehicle.fuel_type} / ${vehicle.transmission}`;
  document.getElementById('spec-vin').textContent = vehicle.vin;

  // Müşteri takip kodu ve SMS kayıtları
  const trackCodeEl = document.getElementById('detail-tracking-code');
  if (trackCodeEl) trackCodeEl.textContent = vehicle.tracking_code || '—';

  const smsContainer = document.getElementById('detail-sms-list');
  const smsLogs = Array.isArray(vehicle.sms_logs) ? vehicle.sms_logs : [];
  if (smsContainer) {
    if (smsLogs.length === 0) {
      smsContainer.innerHTML = '<div class="empty-note">Henüz gönderilmiş SMS kaydı bulunmuyor.</div>';
    } else {
      smsContainer.innerHTML = smsLogs.map(m => `
        <div class="record-row">
          <div class="record-main">
            <div class="record-desc" style="margin-top: 0; color: var(--text);">${escapeHtml(m.message)}</div>
            <div class="record-meta">
              <span class="num">${escapeHtml(formatDateTimeTr(m.created_at))}</span>
              <span class="num">${escapeHtml(m.phone)}</span>
            </div>
          </div>
        </div>
      `).join('');
    }
  }

  document.getElementById('inline-damage-form').style.display = 'none';
  document.getElementById('inline-service-form').style.display = 'none';

  // Hasar kayıtları (yeniden eskiye)
  const damagesContainer = document.getElementById('detail-damages-list');
  const damages = [...(vehicle.damages || [])].sort((a, b) => (parseDateTs(b.reported_date) - parseDateTs(a.reported_date)) || (b.id - a.id));

  if (damages.length === 0) {
    damagesContainer.innerHTML = '<div class="empty-note">Kayıtlı hasar bulunmuyor.</div>';
  } else {
    damagesContainer.innerHTML = damages.map(d => {
      const isRepaired = d.status === 'Onarıldı';
      const costText = formatMoney(d.cost_estimate);
      const stateClass = !isRepaired && d.severity === 'Ağır'
        ? 'is-danger'
        : isRepaired
          ? 'is-accent'
          : '';

      return `
        <div class="record-row">
          <div class="record-main">
            <div class="record-head">
              <span class="record-title">${escapeHtml(d.part)}</span>
              <span class="record-state ${stateClass}">${escapeHtml(d.severity)}</span>
              <span class="record-state ${isRepaired ? 'is-accent' : ''}">${escapeHtml(d.status)}</span>
            </div>
            ${d.description ? `<div class="record-desc">${escapeHtml(d.description)}</div>` : ''}
            <div class="record-meta">
              <span>Kayıt: ${escapeHtml(formatShortDate(d.reported_date, true))}</span>
              ${d.repaired_date ? `<span>Onarım: ${escapeHtml(formatShortDate(d.repaired_date, true))}</span>` : ''}
            </div>
          </div>
          <div class="record-side">
            ${costText !== '—' ? `<span class="record-amount">${escapeHtml(costText)}</span>` : ''}
            ${!isRepaired ? `<button type="button" class="btn btn-secondary btn-sm" onclick="repairDamage(${d.id})">Onarıldı işaretle</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // Servis ve bakım kayıtları (yeniden eskiye)
  const servicesContainer = document.getElementById('detail-services-list');
  const services = [...(vehicle.services || [])].sort((a, b) => (parseDateTs(b.date) - parseDateTs(a.date)) || (b.id - a.id));

  if (services.length === 0) {
    servicesContainer.innerHTML = '<div class="empty-note">Servis kaydı bulunmuyor.</div>';
  } else {
    servicesContainer.innerHTML = services.map(s => {
      const isDone = s.status === 'Tamamlandı';
      const costText = formatMoney(s.cost);

      return `
        <div class="record-row">
          <div class="record-main">
            <div class="record-head">
              <span class="record-title">${escapeHtml(s.type)}</span>
              <span class="record-state ${isDone ? 'is-accent' : ''}">${escapeHtml(s.status)}</span>
            </div>
            ${s.details ? `<div class="record-desc">${escapeHtml(s.details)}</div>` : ''}
            <div class="record-meta">
              <span>${escapeHtml(formatShortDate(s.date, true))}</span>
              ${s.technician ? `<span>${escapeHtml(s.technician)}</span>` : ''}
            </div>
          </div>
          <div class="record-side">
            ${costText !== '—' ? `<span class="record-amount">${escapeHtml(costText)}</span>` : ''}
            ${!isDone ? `<button type="button" class="btn btn-primary btn-sm" onclick="completeService(${s.id})">Bakımı tamamla</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // Maliyet özeti (çift sayım kontrollü)
  const costs = calculateVehicleCosts(vehicle);
  document.getElementById('cost-damage-total').textContent = formatMoneyZero(costs.damageTotal);
  document.getElementById('cost-service-total').textContent = formatMoneyZero(costs.serviceTotal);
  document.getElementById('cost-grand-total').textContent = formatMoneyZero(costs.grandTotal);

  const overlapNoteEl = document.getElementById('cost-overlap-note');
  if (costs.hasOverlap) {
    overlapNoteEl.textContent = 'Not: Hasar tahmini ile eşleşen bakım tutarları Genel Toplam hesabında çift sayılmamıştır.';
    overlapNoteEl.style.display = 'block';
  } else {
    overlapNoteEl.style.display = 'none';
  }

  document.getElementById('detail-modal').classList.add('open');
}

function closeDetailModal() {
  document.getElementById('detail-modal').classList.remove('open');
  selectedVehicleId = null;
}

// ---------------- İŞ EMRİ YAZDIRMA (KURUMSAL A4 FORM, HARİCİ KÜTÜPHANESİZ) ----------------
function printWorkOrder() {
  const vehicle = allVehicles.find(v => v.id === selectedVehicleId);
  if (!vehicle) return;

  const printArea = document.getElementById('print-work-order');
  if (!printArea) return;

  const costs = calculateVehicleCosts(vehicle);
  const damages = [...(vehicle.damages || [])].sort((a, b) => (parseDateTs(b.reported_date) - parseDateTs(a.reported_date)) || (b.id - a.id));
  const services = [...(vehicle.services || [])].sort((a, b) => (parseDateTs(b.date) - parseDateTs(a.date)) || (b.id - a.id));
  const docYear = new Date().getFullYear();
  const orderCode = `TZN-${docYear}-${String(vehicle.id).padStart(4, '0')}`;
  const trackingCode = vehicle.tracking_code || '—';
  const deliveryTitle = vehicle.status === 'Teslim Edildi' ? 'Teslim Tarihi' : 'Tahmini Teslim';

  const damagesRows = damages.length === 0
    ? '<tr><td colspan="5" class="pwo-empty">Kayıtlı hasar tespiti bulunmuyor.</td></tr>'
    : damages.map((d, idx) => `
        <tr>
          <td class="pwo-idx">${idx + 1}</td>
          <td>
            <div class="pwo-item-title">${escapeHtml(d.part)}</div>
            ${d.description ? `<div class="pwo-item-desc">${escapeHtml(d.description)}</div>` : ''}
          </td>
          <td>${escapeHtml(d.severity)}</td>
          <td>${escapeHtml(d.status)}</td>
          <td class="pwo-num">${escapeHtml(formatMoney(d.cost_estimate))}</td>
        </tr>
      `).join('');

  const servicesRows = services.length === 0
    ? '<tr><td colspan="5" class="pwo-empty">Kayıtlı servis işlemi bulunmuyor.</td></tr>'
    : services.map(s => `
        <tr>
          <td class="pwo-date">${escapeHtml(formatShortDate(s.date, true))}</td>
          <td>
            <div class="pwo-item-title">${escapeHtml(s.type)}</div>
            ${s.details ? `<div class="pwo-item-desc">${escapeHtml(s.details)}</div>` : ''}
          </td>
          <td>${escapeHtml(s.technician || 'Atölye')}</td>
          <td>${escapeHtml(s.status)}</td>
          <td class="pwo-num">${escapeHtml(formatMoney(s.cost))}</td>
        </tr>
      `).join('');

  printArea.innerHTML = `
    <div class="pwo-sheet">
      <div class="pwo-top-bar"></div>

      <div class="pwo-header">
        <div class="pwo-brand-block">
          <img src="/logo.png" alt="Tüzen Otomotiv" class="pwo-logo">
          <div>
            <div class="pwo-brand">TÜZEN OTOMOTİV</div>
            <div class="pwo-brand-sub">Oto Servis, Mekanik, Kaporta ve Ekspertiz Merkezi</div>
            <div class="pwo-brand-contact">Atatürk Oto Sanayi Sitesi, 2. Kısım 14. Sok. No: 28, Maslak / İstanbul &nbsp;|&nbsp; Tel: 0 555 555 55 55</div>
          </div>
        </div>

        <div class="pwo-doc-box">
          <div class="pwo-doc-badge">SERVİS İŞ EMRİ FORMU</div>
          <div class="pwo-doc-meta">
            <div><span>İş Emri No</span><strong>${escapeHtml(orderCode)}</strong></div>
            <div><span>Belge Tarihi</span><strong>${escapeHtml(formatShortDate(getTodayIso(), true))}</strong></div>
            <div><span>Araç Durumu</span><strong>${escapeHtml(getStatusLabel(vehicle.status))}</strong></div>
          </div>
        </div>
      </div>

      <div class="pwo-cards">
        <div class="pwo-card">
          <div class="pwo-card-head">MÜŞTERİ VE KABUL BİLGİLERİ</div>
          <div class="pwo-kv-list">
            <div class="pwo-kv"><span>Müşteri Adı</span><strong>${escapeHtml(vehicle.customer)}</strong></div>
            <div class="pwo-kv"><span>Telefon</span><strong class="pwo-mono">${escapeHtml(vehicle.phone)}</strong></div>
            <div class="pwo-kv"><span>Servis Giriş Tarihi</span><strong class="pwo-mono">${escapeHtml(formatShortDate(vehicle.intake_date || vehicle.created_at, true))}</strong></div>
            <div class="pwo-kv"><span>${escapeHtml(deliveryTitle)}</span><strong class="pwo-mono">${escapeHtml(formatShortDate(vehicle.delivery_date, true))}</strong></div>
            <div class="pwo-kv"><span>Müşteri Takip Kodu</span><strong class="pwo-mono">${escapeHtml(trackingCode)}</strong></div>
          </div>
        </div>

        <div class="pwo-card">
          <div class="pwo-card-head">ARAÇ KİMLİK BİLGİLERİ</div>
          <div class="pwo-kv-list">
            <div class="pwo-kv"><span>Plaka</span><strong><span class="pwo-plate">${escapeHtml(vehicle.plate)}</span></strong></div>
            <div class="pwo-kv"><span>Marka / Model</span><strong>${escapeHtml(vehicle.brand)} ${escapeHtml(vehicle.model)}</strong></div>
            <div class="pwo-kv"><span>Model Yılı / Km</span><strong class="pwo-mono">${escapeHtml(vehicle.year)} &nbsp;/&nbsp; ${escapeHtml(vehicle.mileage)}</strong></div>
            <div class="pwo-kv"><span>Yakıt / Şanzıman</span><strong>${escapeHtml(vehicle.fuel_type)} / ${escapeHtml(vehicle.transmission)}</strong></div>
            <div class="pwo-kv"><span>Şasi No (VIN)</span><strong class="pwo-mono">${escapeHtml(vehicle.vin)}</strong></div>
          </div>
        </div>
      </div>

      <div class="pwo-section">
        <div class="pwo-section-title">1. Hasar ve Ekspertiz Tespitleri</div>
        <table class="pwo-table">
          <thead>
            <tr>
              <th style="width: 30px;">#</th>
              <th>Hasarlı Bölge ve Tespit Açıklaması</th>
              <th style="width: 72px;">Derece</th>
              <th style="width: 82px;">Durum</th>
              <th class="pwo-num" style="width: 100px;">Tahmini Tutar</th>
            </tr>
          </thead>
          <tbody>${damagesRows}</tbody>
        </table>
      </div>

      <div class="pwo-section">
        <div class="pwo-section-title">2. Uygulanan Servis ve Bakım İşlemleri</div>
        <table class="pwo-table">
          <thead>
            <tr>
              <th style="width: 84px;">Tarih</th>
              <th>İşlem Kalemi ve Atölye Notları</th>
              <th style="width: 104px;">Sorumlu</th>
              <th style="width: 88px;">Durum</th>
              <th class="pwo-num" style="width: 96px;">Tutar</th>
            </tr>
          </thead>
          <tbody>${servicesRows}</tbody>
        </table>
      </div>

      <div class="pwo-bottom-grid">
        <div class="pwo-terms">
          <div class="pwo-terms-title">Teslim ve Bilgilendirme Notu</div>
          <p>
            Bu iş emrinde belirtilen bakım, parça ve onarım işlemleri servis kayıtlarına uygun olarak
            yürütülmüştür. Araç teslim öncesi son kontrol aşamasından geçirilir. Müşteri, aracın mevcut
            durumunu ve yapılan işlemlerin özetini inceleyerek teslim aldığını beyan eder.
          </p>
          ${vehicle.tracking_code ? `<div class="pwo-track-ref">Çevrimiçi araç takip kodu: <strong>${escapeHtml(vehicle.tracking_code)}</strong></div>` : ''}
        </div>

        <div class="pwo-costs">
          <div class="pwo-costs-head">MALİYET ÖZETİ</div>
          <div class="pwo-cost-line"><span>Hasar Toplamı</span><strong>${escapeHtml(formatMoneyZero(costs.damageTotal))}</strong></div>
          <div class="pwo-cost-line"><span>Bakım Toplamı</span><strong>${escapeHtml(formatMoneyZero(costs.serviceTotal))}</strong></div>
          <div class="pwo-cost-line pwo-cost-grand"><span>GENEL TOPLAM</span><span>${escapeHtml(formatMoneyZero(costs.grandTotal))}</span></div>
          ${costs.hasOverlap ? '<div class="pwo-cost-note">* Hasar tahmini ile eşleşen bakım kalemleri genel toplamda çift sayılmamıştır.</div>' : ''}
        </div>
      </div>

      <div class="pwo-signatures">
        <div class="pwo-sig-card">
          <div class="pwo-sig-label">SERVİS YETKİLİSİ / ATÖLYE ŞEFİ</div>
          <div class="pwo-sig-space"></div>
          <div class="pwo-sig-foot">Ad Soyad / İmza / Kaşe</div>
        </div>
        <div class="pwo-sig-card">
          <div class="pwo-sig-label">ARAÇ SAHİBİ / TESLİM ALAN</div>
          <div class="pwo-sig-space"></div>
          <div class="pwo-sig-foot">${escapeHtml(vehicle.customer)} — İmza</div>
        </div>
      </div>

      <div class="pwo-footer">
        <span>Tüzen Otomotiv — Resmi Servis İş Emri Çıktısı</span>
        <span>${escapeHtml(orderCode)}</span>
      </div>
    </div>
  `;

  window.print();
}

function copyVinToClipboard() {
  const vinEl = document.getElementById('spec-vin');
  if (!vinEl || !vinEl.textContent || vinEl.textContent === '—') return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(vinEl.textContent.trim())
      .then(() => showToast('Şasi numarası kopyalandı.'))
      .catch(() => {});
  }
}

function formatDateTimeTr(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const day = d.getDate();
  const month = TR_MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} ${hh}:${mm}`;
}

function copyTrackingCode(explicitCode) {
  const code = explicitCode || (document.getElementById('detail-tracking-code')?.textContent || '').trim();
  if (!code || code === '—') return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code)
      .then(() => showToast('Takip kodu kopyalandı.'))
      .catch(() => {});
  }
}

async function sendTrackingSms() {
  if (!selectedVehicleId) return;
  const btn = document.getElementById('detail-sms-btn');
  if (btn) btn.disabled = true;

  try {
    const res = await adminFetch(`/api/admin/vehicles/${selectedVehicleId}/sms`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      showToast(data.error || 'SMS kaydı oluşturulamadı.', 'danger');
      return;
    }
    showToast('SMS kaydı oluşturuldu.');
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
    showToast('SMS kaydı oluşturulamadı.', 'danger');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleDetailDateChange() {
  if (!selectedVehicleId) return;
  updateDetailDateHints();

  const intake_date = document.getElementById('detail-intake-date').value;
  const delivery_date = document.getElementById('detail-delivery-date').value;

  try {
    const res = await adminFetch(`/api/admin/vehicles/${selectedVehicleId}/dates`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intake_date, delivery_date })
    });
    if (res.ok) {
      showToast('Tarihler güncellendi.');
      await loadVehiclesFromDatabase();
      openVehicleDetail(selectedVehicleId);
    }
  } catch (error) {
    console.error(error);
    showToast('Tarihler güncellenemedi.', 'danger');
  }
}

async function handleDetailStatusChange() {
  const select = document.getElementById('detail-status-select');
  const newStatus = select.value;
  const vehicle = allVehicles.find(v => v.id === selectedVehicleId);
  if (!vehicle) return;

  // Devam eden bakım varsa teslime hazır durumuna geçişi engelle
  if (newStatus === 'Musait') {
    const ongoingServices = (vehicle.services || []).filter(s => s.status !== 'Tamamlandı');
    if (ongoingServices.length > 0) {
      select.value = vehicle.status;
      const listHtml = ongoingServices.map(s => `
        <li>
          <span>${escapeHtml(s.type)}</span>
          <span class="num">${escapeHtml(formatMoney(s.cost))}</span>
        </li>
      `).join('');

      await showAppDialog({
        title: 'Devam eden bakım mevcut',
        bodyHtml: `
          <p class="dialog-text">Bu araçta tamamlanmamış servis işlemleri var. Devam eden bakımlar kapatılmadan araç teslime hazır durumuna alınamaz.</p>
          <ul class="dialog-list">${listHtml}</ul>
          <p class="dialog-note">Aşağıdaki listeden ilgili işlemi tamamlayıp tekrar deneyin.</p>
        `,
        confirmText: 'Tamam'
      });
      return;
    }
  }

  try {
    const response = await adminFetch(`/api/admin/vehicles/${selectedVehicleId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newStatus })
    });
    const data = await response.json();

    if (!response.ok || !data.success) {
      select.value = vehicle.status;
      await showAppDialog({
        title: 'İşlem tamamlanamadı',
        bodyHtml: `<p class="dialog-text">${escapeHtml(data.error || 'Bilinmeyen hata')}</p>`,
        confirmText: 'Kapat'
      });
      return;
    }

    if (newStatus === 'Musait' && data.autoRepairedCount > 0) {
      showToast(`Araç teslime hazır yapıldı, ${data.autoRepairedCount} aktif hasar onarıldı.`);
    } else {
      showToast(`Durum güncellendi: ${getStatusLabel(newStatus)}`);
    }

    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
    showToast('Durum güncellenemedi.', 'danger');
  }
}

async function confirmDeliverVehicle(vehicleId) {
  const vehicle = allVehicles.find(v => v.id === vehicleId);
  if (!vehicle || vehicle.status !== 'Musait') return;

  const confirmed = await showAppDialog({
    title: 'Araç teslim onayı',
    bodyHtml: `
      <p class="dialog-text"><strong>${escapeHtml(vehicle.plate)}</strong> plakalı araç, <strong>${escapeHtml(vehicle.customer)}</strong> adına teslim edilecek.</p>
      <p class="dialog-note">Araç atölye listesinden çıkarılır ve teslim tarihiyle birlikte servis geçmişine kaydedilir. Araç, müşteri ve işlem kayıtları silinmez.</p>
    `,
    confirmText: 'Teslim et',
    cancelText: 'Vazgeç',
    confirmClass: 'btn-primary'
  });

  if (!confirmed) return;

  try {
    const res = await adminFetch(`/api/admin/vehicles/${vehicle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      showToast(data.error || 'Teslim işlemi tamamlanamadı.', 'danger');
      return;
    }

    if (selectedVehicleId === vehicle.id) {
      closeDetailModal();
    }

    await loadVehiclesFromDatabase();
    showToast(`${vehicle.plate} teslim edildi.`);
  } catch (error) {
    console.error(error);
    showToast('Teslim işlemi sırasında hata oluştu.', 'danger');
  }
}

async function deleteSelectedVehicle() {
  const vehicle = allVehicles.find(v => v.id === selectedVehicleId);
  if (!vehicle) return;

  const confirmed = await showAppDialog({
    title: 'Araç kaydını sil',
    bodyHtml: `<p class="dialog-text"><strong>${escapeHtml(vehicle.plate)}</strong> plakalı aracı ve ilişkili tüm hasar ve servis kayıtlarını silmek istediğinize emin misiniz?</p>`,
    confirmText: 'Sil',
    cancelText: 'Vazgeç',
    confirmClass: 'btn-danger'
  });

  if (confirmed) {
    try {
      await adminFetch(`/api/admin/vehicles/${vehicle.id}`, { method: 'DELETE' });
      closeDetailModal();
      showToast(`${vehicle.plate} silindi.`);
      await loadVehiclesFromDatabase();
    } catch (error) {
      console.error(error);
      showToast('Kayıt silinemedi.', 'danger');
    }
  }
}

// ---------------- 5. HASAR & SERVİS EKLEME / TAMAMLAMA ----------------
function toggleAddDamageForm() {
  const form = document.getElementById('inline-damage-form');
  const isOpening = form.style.display === 'none';
  form.style.display = isOpening ? 'block' : 'none';
  if (isOpening) {
    document.getElementById('quick-damage-preset').value = '';
    document.getElementById('new-dmg-part').value = '';
    document.getElementById('new-dmg-cost').value = '';
    document.getElementById('new-dmg-desc').value = '';
  }
}

async function submitNewDamage() {
  const part = document.getElementById('new-dmg-part').value.trim();
  const severity = document.getElementById('new-dmg-severity').value;
  const cost = document.getElementById('new-dmg-cost').value.replace(/₺/g, '').trim();
  const desc = document.getElementById('new-dmg-desc').value.trim();

  if (!part) {
    showToast('Hasarlı bölgeyi yazın.', 'danger');
    document.getElementById('new-dmg-part').focus();
    return;
  }

  try {
    await adminFetch('/api/admin/damages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicle_id: selectedVehicleId,
        part,
        severity,
        cost_estimate: cost,
        description: desc
      })
    });
    showToast('Hasar kaydı eklendi.');
    toggleAddDamageForm();
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
    showToast('Hasar kaydı eklenemedi.', 'danger');
  }
}

async function repairDamage(damageId) {
  try {
    await adminFetch(`/api/admin/damages/${damageId}/repair`, { method: 'PUT' });
    showToast('Hasar onarıldı olarak işaretlendi.');
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
    showToast('Hasar güncellenemedi.', 'danger');
  }
}

function toggleAddServiceForm() {
  const form = document.getElementById('inline-service-form');
  const isOpening = form.style.display === 'none';
  form.style.display = isOpening ? 'block' : 'none';
  if (isOpening) {
    document.getElementById('quick-service-preset').value = '';
    document.getElementById('new-srv-type').value = '';
    document.getElementById('new-srv-cost').value = '';
    document.getElementById('new-srv-details').value = '';
  }
}

async function submitNewService() {
  const type = document.getElementById('new-srv-type').value.trim();
  const cost = document.getElementById('new-srv-cost').value.replace(/₺/g, '').trim();
  const details = document.getElementById('new-srv-details').value.trim();

  if (!type) {
    showToast('İşlem adını yazın.', 'danger');
    document.getElementById('new-srv-type').focus();
    return;
  }

  try {
    await adminFetch('/api/admin/services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vehicle_id: selectedVehicleId,
        type,
        cost,
        details,
        status: 'Devam Ediyor'
      })
    });
    showToast('Servis kaydı eklendi.');
    toggleAddServiceForm();
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
    showToast('Servis kaydı eklenemedi.', 'danger');
  }
}

async function completeService(serviceId) {
  try {
    const res = await adminFetch(`/api/admin/services/${serviceId}/complete`, { method: 'PUT' });
    if (res.ok) {
      showToast('Bakım tamamlandı.');
      await loadVehiclesFromDatabase();
      if (selectedVehicleId) {
        const vehicle = allVehicles.find(v => v.id === selectedVehicleId);
        const ongoing = (vehicle && vehicle.services)
          ? vehicle.services.filter(s => s.status !== 'Tamamlandı')
          : [];
        if (ongoing.length === 0 && vehicle && vehicle.status !== 'Musait') {
          const shouldReady = await showAppDialog({
            title: 'Tüm bakımlar tamamlandı',
            bodyHtml: `<p class="dialog-text"><strong>${escapeHtml(vehicle.plate)}</strong> için devam eden işlem kalmadı. Aracı teslime hazır durumuna almak ister misiniz?</p>`,
            confirmText: 'Teslime hazır yap',
            cancelText: 'Şimdilik kalsın'
          });
          if (shouldReady) {
            await adminFetch(`/api/admin/vehicles/${selectedVehicleId}/status`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ newStatus: 'Musait' })
            });
            await loadVehiclesFromDatabase();
          }
        }
        openVehicleDetail(selectedVehicleId);
      }
    }
  } catch (error) {
    console.error(error);
    showToast('İşlem tamamlanamadı.', 'danger');
  }
}

// ---------------- 6. HAZIR ŞABLONLAR (CÜMLE DÜZENİNDE) ----------------
function applyServicePreset(key) {
  const typeEl = document.getElementById('new-srv-type');
  const costEl = document.getElementById('new-srv-cost');
  const detailsEl = document.getElementById('new-srv-details');
  if (!key || !typeEl || !costEl || !detailsEl) return;

  const presets = {
    '15k': { type: '15.000 km periyodik bakım', cost: '4.500 ₺', details: 'Motor yağı (5W-30 tam sentetik), yağ, hava ve polen filtresi değişimi. Sıvı kontrolleri.' },
    '60k': { type: '60.000 km ağır bakım', cost: '14.500 ₺', details: 'Triger seti, devirdaim pompası, fren hidroliği, bujiler ve tüm filtreler yenilendi.' },
    '100k': { type: '100.000 km genel revizyon', cost: '18.000 ₺', details: 'Şanzıman yağı ve filtresi, V-kayışı, antifriz değişimi ve alt takım kontrolü.' },
    '300k': { type: '300.000 km kapsamlı bakım', cost: '28.500 ₺', details: 'Enjektör temizliği, DPF rejenerasyonu, turbo basınç testi, kayış ve filtre yenilemesi.' },
    'brake': { type: 'Fren sistemi ve balata değişimi', cost: '3.800 ₺', details: 'Ön ve arka fren balataları yenilendi, diskler taşlandı ve hidrolik yağı tazelendi.' },
    'ac': { type: 'Klima bakımı ve gaz dolumu', cost: '2.200 ₺', details: 'R134a gaz dolumu, polen filtresi değişimi ve kanal temizliği.' },
    'front': { type: 'Ön takım ve süspansiyon revizyonu', cost: '8.500 ₺', details: 'Salıncak burçları, rot başları, Z-rotlar, amortisör takozları ve rot-balans ayarı.' },
    'checkup': { type: 'Genel ekspertiz ve kontrol', cost: '3.000 ₺', details: 'Mekanik, elektronik arıza teşhis ve boya mikron ölçüm kontrolleri.' }
  };

  if (presets[key]) {
    typeEl.value = presets[key].type;
    costEl.value = presets[key].cost;
    detailsEl.value = presets[key].details;
  }
}

function applyDamagePreset(key) {
  const partEl = document.getElementById('new-dmg-part');
  const sevEl = document.getElementById('new-dmg-severity');
  const costEl = document.getElementById('new-dmg-cost');
  const descEl = document.getElementById('new-dmg-desc');
  if (!key || !partEl) return;

  const presets = {
    'bumper_scratch': { part: 'Ön ve arka tampon', sev: 'Hafif', cost: '2.500 ₺', desc: 'Tampon köşesinde sürtme ve çizik. Lokal boya ve plastik onarım.' },
    'fender_dent': { part: 'Çamurluk', sev: 'Orta', cost: '3.500 ₺', desc: 'Çamurluk sacında göçük ve sürtme. Boyasız göçük düzeltme (PDR).' },
    'hood_stone': { part: 'Motor kaputu', sev: 'Hafif', cost: '3.000 ₺', desc: 'Taş vurukları ve hafif ezilme. Rötuş ve lokal onarım.' },
    'door_park': { part: 'Kapı sacı', sev: 'Orta', cost: '4.000 ₺', desc: 'Otopark sürtmesi kaynaklı sac ezilmesi. Düzeltme ve lokal boya.' },
    'heavy_crash': { part: 'Ön panel ve şasi', sev: 'Ağır', cost: '45.000 ₺', desc: 'Ön çarpışma sonucu şasi ucu ve travers eğikliği. Robotlu şasi tezgahı işlemi.' },
    'mechanic_wear': { part: 'Mekanik ve yürüyen aksam', sev: 'Orta', cost: '7.500 ₺', desc: 'Kontrollerde mekanik aşınma tespit edildi. Parça revizyonu gerekli.' }
  };

  if (presets[key]) {
    partEl.value = presets[key].part;
    if (sevEl) sevEl.value = presets[key].sev;
    if (costEl) costEl.value = presets[key].cost;
    if (descEl) descEl.value = presets[key].desc;
  }
}

// ---------------- 7. ARAÇ MARKA & MODEL KATALOĞU ----------------
const CAR_CATALOG = {
  "Alfa Romeo": ["Giulietta", "Giulia", "Stelvio", "Tonale", "147", "156", "159", "MiTo", "4C"],
  "Audi": ["A1", "A3 Sedan", "A3 Sportback", "A4 Sedan", "A4 Avant", "A5 Coupe", "A5 Sportback", "A6 Sedan", "A6 Avant", "A7 Sportback", "A8", "Q2", "Q3", "Q3 Sportback", "Q5", "Q7", "Q8", "Q8 e-tron", "e-tron GT", "TT", "R8", "RS3", "RS6"],
  "BMW": ["1 Serisi", "2 Serisi Gran Coupe", "2 Serisi Active Tourer", "3 Serisi Sedan", "3 Serisi Touring", "4 Serisi Coupe", "4 Serisi Gran Coupe", "5 Serisi Sedan", "5 Serisi Touring", "6 Serisi GT", "7 Serisi", "8 Serisi Gran Coupe", "X1", "X2", "X3", "X4", "X5", "X6", "X7", "i4", "i5", "i7", "iX", "iX1", "iX3", "M3", "M4", "M5", "Z4"],
  "Chery": ["Omoda 5", "Tiggo 7 Pro", "Tiggo 8 Pro", "Tiggo 4 Pro", "Arrizo 8"],
  "Chevrolet": ["Cruze", "Aveo", "Captiva", "Trax", "Spark", "Kalos", "Lacetti", "Camaro", "Corvette", "Epica"],
  "Citroën": ["C3", "C3 Aircross", "C4", "C4 X", "C5 Aircross", "C-Elysée", "Berlingo", "Ami", "Nemo", "Jumpy", "Spacetourer", "C1", "C5", "Xsara"],
  "Cupra": ["Formentor", "Leon", "Ateca", "Born", "Tavascan"],
  "Dacia": ["Duster", "Sandero", "Sandero Stepway", "Jogger", "Spring", "Lodgy", "Dokker", "Logan"],
  "DS Automobiles": ["DS 4", "DS 7", "DS 9", "DS 3 Crossback"],
  "Fiat": ["Egea Sedan", "Egea Cross", "Egea Hatchback", "Egea Station Wagon", "Fiorino", "Doblo", "500", "500X", "500L", "500e", "Panda", "Linea", "Punto", "Grande Punto", "Bravo", "Albea", "Palio", "Uno", "Marea", "Tempra", "Ducato", "Scudo"],
  "Ford": ["Focus", "Fiesta", "Puma", "Kuga", "Mondeo", "Tourneo Courier", "Tourneo Connect", "Tourneo Custom", "Transit", "Transit Custom", "Transit Courier", "Ranger", "EcoSport", "Edge", "Mustang", "Mustang Mach-E", "C-Max", "B-Max", "S-Max", "Galaxy", "Escort", "Taunus"],
  "Honda": ["Civic Sedan", "Civic Hatchback", "City", "Jazz", "HR-V", "CR-V", "Accord", "ZR-V", "e:Ny1", "S2000"],
  "Hyundai": ["i10", "i20", "i30", "Elantra", "Bayon", "Kona", "Tucson", "Santa Fe", "Ioniq 5", "Ioniq 6", "Staria", "Accent", "Accent Blue", "Accent Era", "Getz", "Matrix", "ix35", "H-100", "Sonata"],
  "Isuzu": ["D-Max", "NPR", "NQR"],
  "Iveco": ["Daily"],
  "Jeep": ["Renegade", "Compass", "Avenger", "Wrangler", "Grand Cherokee", "Cherokee"],
  "Kia": ["Picanto", "Rio", "Ceed", "Ceed SW", "XCeed", "Stonic", "Sportage", "Sorento", "EV6", "EV9", "Niro", "Cerato", "Bongo", "Carnival", "Soul"],
  "Land Rover": ["Range Rover", "Range Rover Sport", "Range Rover Velar", "Range Rover Evoque", "Defender", "Discovery", "Discovery Sport", "Freelander"],
  "Lexus": ["ES", "RX", "NX", "UX", "LBX", "LS", "LC"],
  "Mazda": ["Mazda 2", "Mazda 3", "Mazda 6", "CX-3", "CX-5", "CX-30", "MX-5", "RX-8"],
  "Mercedes-Benz": ["A-Serisi Sedan", "A-Serisi Hatchback", "B-Serisi", "C-Serisi Sedan", "C-Serisi Coupe", "E-Serisi Sedan", "E-Serisi Coupe", "S-Serisi", "CLA", "CLS", "GLA", "GLB", "GLC", "GLE", "GLS", "G-Serisi", "EQA", "EQB", "EQC", "EQE Sedan", "EQE SUV", "EQS Sedan", "EQS SUV", "Vito", "V-Serisi", "Sprinter", "Citan"],
  "MG": ["ZS", "HS", "ZS EV", "MG4", "MG5", "Cyberster"],
  "MINI": ["Cooper 3 Kapı", "Cooper 5 Kapı", "Cooper Clubman", "Countryman", "Cooper Cabrio", "Aceman"],
  "Mitsubishi": ["Space Star", "Colt", "ASX", "Eclipse Cross", "L200", "Outlander", "Pajero", "Lancer", "Carisma"],
  "Nissan": ["Micra", "Juke", "Qashqai", "X-Trail", "Navara", "Note", "Pulsar", "Leaf", "Almera", "Primera", "Pathfinder", "Patrol"],
  "Opel": ["Corsa", "Astra", "Mokka", "Crossland", "Grandland", "Combo Life", "Combo Cargo", "Insignia", "Vectra", "Zafira", "Meriva", "Vivaro", "Movano", "Tigra"],
  "Peugeot": ["208", "308", "408", "508", "2008", "3008", "5008", "Rifter", "Partner", "Expert", "Boxer", "206", "207", "301", "307", "407", "508 SW", "RCZ"],
  "Porsche": ["911 Carrera", "718 Cayman", "718 Boxster", "Panamera", "Macan", "Cayenne", "Taycan"],
  "Renault": ["Clio", "Megane Sedan", "Megane E-Tech", "Megane Hatchback", "Captur", "Austral", "Duster", "Kadjar", "Talisman", "Symbol", "Taliant", "Fluence", "Express", "Kangoo", "Trafic", "Master", "Zoe", "Koleos", "Laguna", "Scenic", "Modus", "Toros", "R12", "R9 Broadway"],
  "SEAT": ["Ibiza", "Leon", "Arona", "Ateca", "Tarraco", "Toledo", "Cordoba", "Altea"],
  "Skoda": ["Fabia", "Scala", "Octavia", "Superb", "Kamiq", "Karoq", "Kodiaq", "Enyaq", "Rapid", "Yeti", "Roomster"],
  "SsangYong": ["Torres", "Korando", "Tivoli", "Rexton", "Musso Grand"],
  "Subaru": ["Crosstrek", "XV", "Forester", "Outback", "Impreza", "Solterra", "BRZ"],
  "Suzuki": ["Swift", "Vitara", "S-Cross", "Jimny", "Ignis", "Baleno", "SX4"],
  "Tesla": ["Model 3", "Model Y", "Model S", "Model X", "Cybertruck"],
  "Togg": ["T10X", "T10F"],
  "Toyota": ["Corolla Sedan", "Corolla Cross", "Corolla Hatchback", "Yaris", "Yaris Cross", "C-HR", "RAV4", "Hilux", "Proace City", "Camry", "Land Cruiser", "Land Cruiser Prado", "Auris", "Avensis", "Verso", "Aygo", "Prius"],
  "Volkswagen": ["Polo", "Golf", "Taigo", "T-Roc", "T-Cross", "Tiguan", "Tiguan Allspace", "Touareg", "Passat", "Passat Variant", "Arteon", "ID.3", "ID.4", "ID.7", "Caddy", "Transporter", "Caravelle", "Crafter", "Amarok", "Jetta", "Scirocco", "Bora", "Beetle"],
  "Volvo": ["EX30", "XC40", "XC60", "XC90", "S60", "S90", "V60", "V90", "C40 Recharge", "V40"]
};

let isBrandManualMode = false;
let isModelManualMode = false;

function initCarCatalog() {
  const brandSelect = document.getElementById('add-brand-select');
  if (!brandSelect) return;

  const brands = Object.keys(CAR_CATALOG).sort((a, b) => a.localeCompare(b, 'tr'));
  brandSelect.innerHTML = `
    <option value="">Marka seçin</option>
    ${brands.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('')}
    <option value="__MANUAL__">Diğer (elle yaz)</option>
  `;
  resetModelSelect();
}

function resetModelSelect() {
  const modelSelect = document.getElementById('add-model-select');
  if (!modelSelect) return;
  modelSelect.disabled = true;
  modelSelect.innerHTML = '<option value="">Önce marka seçin</option>';
}

function onBrandSelectChange(brand) {
  const brandInput = document.getElementById('add-brand-input');
  const brandSelect = document.getElementById('add-brand-select');
  const toggleBtn = document.getElementById('btn-toggle-brand');

  if (brand === '__MANUAL__') {
    isBrandManualMode = true;
    brandSelect.style.display = 'none';
    brandInput.style.display = 'block';
    brandInput.value = '';
    brandInput.focus();
    if (toggleBtn) toggleBtn.textContent = 'Listeden seç';
    enableModelForManual();
    return;
  }

  const modelSelect = document.getElementById('add-model-select');
  const modelInput = document.getElementById('add-model-input');
  const modelToggle = document.getElementById('btn-toggle-model');

  if (!brand) {
    resetModelSelect();
    return;
  }

  const models = CAR_CATALOG[brand] || [];
  modelSelect.disabled = false;
  modelSelect.style.display = 'block';
  if (modelInput) modelInput.style.display = 'none';
  isModelManualMode = false;
  if (modelToggle) modelToggle.textContent = 'Elle yaz';

  modelSelect.innerHTML = `
    <option value="">Model seçin</option>
    ${models.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
    <option value="__MANUAL__">Diğer (elle yaz)</option>
  `;
}

function onModelSelectChange(model) {
  if (model === '__MANUAL__') toggleModelMode(true);
}

function toggleBrandMode(forceManual = null) {
  const brandSelect = document.getElementById('add-brand-select');
  const brandInput = document.getElementById('add-brand-input');
  const toggleBtn = document.getElementById('btn-toggle-brand');

  isBrandManualMode = forceManual !== null ? forceManual : !isBrandManualMode;

  if (isBrandManualMode) {
    brandSelect.style.display = 'none';
    brandInput.style.display = 'block';
    brandInput.focus();
    if (toggleBtn) toggleBtn.textContent = 'Listeden seç';
    enableModelForManual();
  } else {
    brandSelect.style.display = 'block';
    brandInput.style.display = 'none';
    if (brandSelect.value === '__MANUAL__') brandSelect.value = '';
    if (toggleBtn) toggleBtn.textContent = 'Elle yaz';
    if (brandSelect.value) onBrandSelectChange(brandSelect.value);
    else resetModelSelect();
  }
}

function toggleModelMode(forceManual = null) {
  const modelSelect = document.getElementById('add-model-select');
  const modelInput = document.getElementById('add-model-input');
  const toggleBtn = document.getElementById('btn-toggle-model');

  isModelManualMode = forceManual !== null ? forceManual : !isModelManualMode;

  if (isModelManualMode) {
    modelSelect.style.display = 'none';
    modelInput.style.display = 'block';
    modelInput.focus();
    if (toggleBtn) toggleBtn.textContent = 'Listeden seç';
  } else {
    modelSelect.style.display = 'block';
    modelInput.style.display = 'none';
    if (modelSelect.value === '__MANUAL__') modelSelect.value = '';
    if (toggleBtn) toggleBtn.textContent = 'Elle yaz';
  }
}

function enableModelForManual() {
  const modelSelect = document.getElementById('add-model-select');
  if (modelSelect) {
    modelSelect.disabled = false;
    modelSelect.innerHTML = `
      <option value="">Model seçin veya elle yazın</option>
      <option value="__MANUAL__">Modeli elle yaz</option>
    `;
  }
}

// ---------------- 8. ARAÇ KABUL MODALI ----------------
function openAddModal() {
  initCarCatalog();
  isBrandManualMode = false;
  isModelManualMode = false;

  document.getElementById('add-brand-select').style.display = 'block';
  document.getElementById('add-brand-select').value = '';
  document.getElementById('add-brand-input').style.display = 'none';
  document.getElementById('add-brand-input').value = '';
  document.getElementById('add-model-select').style.display = 'block';
  document.getElementById('add-model-select').value = '';
  document.getElementById('add-model-select').disabled = true;
  document.getElementById('add-model-input').style.display = 'none';
  document.getElementById('add-model-input').value = '';
  document.getElementById('btn-toggle-brand').textContent = 'Elle yaz';
  document.getElementById('btn-toggle-model').textContent = 'Elle yaz';

  document.getElementById('add-intake-date').value = getTodayIso();
  document.getElementById('add-delivery-date').value = getOffsetIso(2);
  updateAddDateHints();

  document.getElementById('add-modal').classList.add('open');
  document.getElementById('add-plate').focus();
}

function closeAddModal() {
  document.getElementById('add-modal').classList.remove('open');
  document.getElementById('add-vehicle-form').reset();
  document.getElementById('damage-inputs').style.display = 'none';
  resetModelSelect();
}

function toggleDamageInputs() {
  const checked = document.getElementById('add-has-damage').checked;
  document.getElementById('damage-inputs').style.display = checked ? 'block' : 'none';
}

async function handleAddVehicle(e) {
  e.preventDefault();

  const plate = document.getElementById('add-plate').value.trim();

  let brand = '';
  if (isBrandManualMode) {
    brand = document.getElementById('add-brand-input').value.trim();
  } else {
    const sel = document.getElementById('add-brand-select').value;
    brand = (sel === '__MANUAL__') ? document.getElementById('add-brand-input').value.trim() : sel;
  }

  let model = '';
  if (isModelManualMode) {
    model = document.getElementById('add-model-input').value.trim();
  } else {
    const sel = document.getElementById('add-model-select').value;
    model = (sel === '__MANUAL__') ? document.getElementById('add-model-input').value.trim() : sel;
  }

  if (!brand) {
    showToast('Marka seçin veya elle yazın.', 'danger');
    return;
  }

  const year = document.getElementById('add-year').value;
  const status = document.getElementById('add-status').value;
  const mileage = document.getElementById('add-mileage').value.trim();
  const intake_date = document.getElementById('add-intake-date').value;
  const delivery_date = document.getElementById('add-delivery-date').value;
  const customer = document.getElementById('add-customer').value.trim();
  const phone = document.getElementById('add-phone').value.trim();

  const hasDamage = document.getElementById('add-has-damage').checked;
  const damagePart = hasDamage ? document.getElementById('add-damage-part').value.trim() : null;
  const damageSeverity = hasDamage ? document.getElementById('add-damage-severity').value : null;
  const damageDesc = hasDamage ? document.getElementById('add-damage-desc').value.trim() : null;

  try {
    const res = await adminFetch('/api/admin/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plate,
        brand,
        model: model || 'Standart',
        year,
        status,
        mileage,
        intake_date,
        delivery_date,
        customer,
        phone,
        damage_part: damagePart,
        damage_severity: damageSeverity,
        damage_desc: damageDesc
      })
    });

    const data = await res.json();
    if (res.ok) {
      const upperPlate = plate.toUpperCase();
      closeAddModal();
      pageState.workshop = 1;
      await loadVehiclesFromDatabase();
      if (data.tracking_code) {
        await showAppDialog({
          title: 'Araç kabulü tamamlandı',
          bodyHtml: `
            <p class="dialog-text"><strong>${escapeHtml(upperPlate)}</strong> plakalı araç kaydedildi.</p>
            <p class="dialog-text" style="margin-top: 10px;">Müşteri takip kodu: <span class="tracking-code-tag">${escapeHtml(data.tracking_code)}</span></p>
            <p class="dialog-note">Aynı telefon numarasına kayıtlı araçlar bu takip kodunu ortak kullanır.</p>
          `,
          confirmText: 'Tamam'
        });
      } else {
        showToast(`${upperPlate} eklendi.`);
      }
    } else {
      showToast(data.error || 'Araç kaydedilemedi.', 'danger');
    }
  } catch (error) {
    console.error(error);
    showToast('Araç kaydedilemedi.', 'danger');
  }
}

// ---------------- 9. ONAY DİYALOĞU & BİLDİRİM ----------------
function showAppDialog({ title, bodyHtml = '', confirmText = 'Tamam', cancelText = null, confirmClass = 'btn-primary' }) {
  return new Promise((resolve) => {
    activeDialogResolver = resolve;

    document.getElementById('app-dialog-title').textContent = title;
    document.getElementById('app-dialog-body').innerHTML = bodyHtml;

    const footer = document.getElementById('app-dialog-footer');
    footer.innerHTML = '';

    if (cancelText) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary';
      cancelBtn.textContent = cancelText;
      cancelBtn.onclick = () => closeAppDialog(false);
      footer.appendChild(cancelBtn);
    }

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = `btn ${confirmClass}`;
    okBtn.textContent = confirmText;
    okBtn.onclick = () => closeAppDialog(true);
    footer.appendChild(okBtn);

    document.getElementById('app-dialog-modal').classList.add('open');
  });
}

function closeAppDialog(result = false) {
  document.getElementById('app-dialog-modal').classList.remove('open');
  if (activeDialogResolver) {
    const fn = activeDialogResolver;
    activeDialogResolver = null;
    fn(Boolean(result));
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = type === 'danger' ? 'toast toast-danger' : 'toast';
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => toast.remove(), 3200);
}
