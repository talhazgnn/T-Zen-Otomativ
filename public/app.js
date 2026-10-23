/**
 * ============================================================
 * PROGARAGE - SAF JAVASCRIPT (VANILLA JS) UYGULAMA MANTIĞI
 * ============================================================
 * Hiçbir kütüphane veya React kullanılmamıştır.
 * Tarayıcının standart 'fetch' API'si ile SQLite veritabanına bağlanır.
 */

// Uygulama Durumu (State)
let allVehicles = [];
let currentFilter = 'ALL';
let currentSearch = '';
let selectedVehicleId = null;

// Sayfa yüklendiğinde çalışacak ana fonksiyon
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  loadVehiclesFromDatabase();
  initCarCatalog();

  // URL hash kontrolü
  if (window.location.hash === '#vehicles') {
    switchView('vehicles');
  } else if (window.location.hash === '#customers') {
    switchView('customers');
  } else if (window.location.hash === '#history') {
    switchView('history');
  }
});

// ---------------- GÖRÜNÜM DEĞİŞTİRİCİ (GENEL BAKIŞ <-> ARAÇ YÖNETİMİ <-> KİŞİLER) ----------------
function switchView(viewName, event) {
  if (event) event.preventDefault();

  // 1. Sidebar menü öğelerinin aktiflik durumunu güncelle
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
    item.classList.remove('active');
  });

  const targetLink = document.querySelector(`.sidebar-nav .nav-item[href="#${viewName}"]`);
  if (targetLink) targetLink.classList.add('active');

  const pageTitle = document.getElementById('header-page-title');
  const dashboardView = document.getElementById('view-dashboard');
  const vehiclesView = document.getElementById('view-vehicles');
  const customersView = document.getElementById('view-customers');
  const historyView = document.getElementById('view-history');

  // Bütün görünümleri gizle
  if (dashboardView) dashboardView.style.display = 'none';
  if (vehiclesView) vehiclesView.style.display = 'none';
  if (customersView) customersView.style.display = 'none';
  if (historyView) historyView.style.display = 'none';

  if (viewName === 'vehicles') {
    if (vehiclesView) {
      vehiclesView.style.display = 'flex';
      vehiclesView.style.flexDirection = 'column';
      vehiclesView.style.gap = '20px';
    }
    if (pageTitle) pageTitle.textContent = 'Araç Yönetimi & Servis Portföyü';
    
    // Arama kutusuna odaklan
    setTimeout(() => {
      const searchInput = document.getElementById('search-input');
      if (searchInput) searchInput.focus();
    }, 50);
  } else if (viewName === 'customers') {
    if (customersView) {
      customersView.style.display = 'flex';
      customersView.style.flexDirection = 'column';
      customersView.style.gap = '20px';
    }
    if (pageTitle) pageTitle.textContent = 'Kişiler & Müşteri Portföyü';
    renderCustomers();

    setTimeout(() => {
      const custSearch = document.getElementById('customer-search-input');
      if (custSearch) custSearch.focus();
    }, 50);
  } else if (viewName === 'history') {
    if (historyView) {
      historyView.style.display = 'flex';
      historyView.style.flexDirection = 'column';
      historyView.style.gap = '20px';
    }
    if (pageTitle) pageTitle.textContent = 'Geçmiş Araba Tamirleri & Servis Kayıtları';
    renderHistory();

    setTimeout(() => {
      const histSearch = document.getElementById('history-search-input');
      if (histSearch) histSearch.focus();
    }, 50);
  } else {
    if (dashboardView) dashboardView.style.display = 'flex';
    if (pageTitle) pageTitle.textContent = 'Genel Bakış';
  }
}

// ---------------- 1. TEMA DEĞİŞTİRİCİ (KAYDIRMALI SİYAH / BEYAZ SLIDER) ----------------
function initTheme() {
  const savedTheme = localStorage.getItem('progarage_theme');
  if (savedTheme === 'dark') {
    document.body.classList.add('dark-theme');
    updateThemeUI(true);
  } else {
    document.body.classList.remove('dark-theme');
    updateThemeUI(false);
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-theme');
  localStorage.setItem('progarage_theme', isDark ? 'dark' : 'light');
  updateThemeUI(isDark);
}

function updateThemeUI(isDark) {
  const checkbox = document.getElementById('theme-toggle-checkbox');
  if (checkbox) checkbox.checked = isDark;
}

// ---------------- 2. SQLITE VERİTABANINDAN ARAÇLARI ÇEKME ----------------
async function loadVehiclesFromDatabase() {
  try {
    const response = await fetch('/api/vehicles');
    if (!response.ok) throw new Error('Veritabanına bağlanılamadı');
    
    allVehicles = await response.json();
    renderAll();
  } catch (error) {
    console.error('Veri çekme hatası:', error);
    showToast('SQLite veritabanı yüklenirken hata oluştu!', 'danger');
  }
}

// ---------------- 3. ARAYÜZÜ GÜNCELLEME (RENDER) ----------------
function renderAll() {
  renderStats();
  renderTable();
  renderDashboardWidgets();
  renderCustomers();
  renderHistory();
}

function renderDashboardWidgets() {
  // 1. Aktif Hasarlar widget'ı (Son 4 hasar)
  const damagesContainer = document.getElementById('dashboard-damages-list');
  if (damagesContainer) {
    const activeDamages = [];
    allVehicles.forEach(v => {
      if (v.damages) {
        v.damages.forEach(d => {
          if (d.status === 'Aktif') {
            activeDamages.push({ ...d, vehiclePlate: v.plate, vehicleBrand: v.brand, vehicleId: v.id });
          }
        });
      }
    });

    if (activeDamages.length === 0) {
      damagesContainer.innerHTML = '<p style="font-size: 13px; color: var(--text-muted); padding: 16px 0;">Atölyede bekleyen aktif hasar kaydı bulunmuyor.</p>';
    } else {
      damagesContainer.innerHTML = activeDamages.slice(0, 4).map(d => `
        <div style="background: var(--bg-secondary); padding: 13px 16px; border-radius: 12px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; transition: transform 0.15s ease;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="plate-badge" style="font-size: 12px; padding: 3px 8px;">${d.vehiclePlate}</span>
            <strong style="font-size: 13px;">${d.part}</strong>
            <span class="badge" style="font-size: 10px; background: var(--color-danger-bg); color: var(--color-danger); border: 1px solid var(--color-danger-border);">${d.severity} Hasar</span>
          </div>
          <button class="btn btn-sm btn-outline" onclick="openVehicleDetail(${d.vehicleId})">İncele</button>
        </div>
      `).join('');
    }
  }

  // 2. Son Servisler widget'ı (Son 4 servis)
  const servicesContainer = document.getElementById('dashboard-services-list');
  if (servicesContainer) {
    const allServices = [];
    allVehicles.forEach(v => {
      if (v.services) {
        v.services.forEach(s => {
          allServices.push({ ...s, vehiclePlate: v.plate, vehicleId: v.id });
        });
      }
    });

    if (allServices.length === 0) {
      servicesContainer.innerHTML = '<p style="font-size: 13px; color: var(--text-muted); padding: 16px 0;">Kayıtlı servis hareketi yok.</p>';
    } else {
      servicesContainer.innerHTML = allServices.slice(0, 4).map(s => `
        <div style="background: var(--bg-secondary); padding: 13px 16px; border-radius: 12px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; transition: transform 0.15s ease;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="plate-badge" style="font-size: 12px; padding: 3px 8px;">${s.vehiclePlate}</span>
            <strong style="font-size: 13px;">${s.type}</strong>
          </div>
          <span style="font-size: 13px; font-weight: 700; color: var(--text-primary);">${s.cost}</span>
        </div>
      `).join('');
    }
  }
}

function renderStats() {
  const total = allVehicles.length;
  const available = allVehicles.filter(v => v.status === 'Musait').length;
  const maintenance = allVehicles.filter(v => v.status === 'Bakimda').length;
  const damaged = allVehicles.filter(v => v.status === 'Agir Hasarli').length;

  // Toplam aktif hasar sayısı
  const totalActiveDamages = allVehicles.reduce((acc, v) => {
    return acc + (v.damages ? v.damages.filter(d => d.status === 'Aktif').length : 0);
  }, 0);

  // Üst İstatistik Kartları
  document.getElementById('kpi-total').textContent = total;
  document.getElementById('kpi-available').textContent = available;
  document.getElementById('kpi-maintenance').textContent = maintenance;
  document.getElementById('kpi-damaged').textContent = damaged;
  document.getElementById('kpi-active-damages').textContent = `${totalActiveDamages} aktif hasar kaydı`;

  // Sol Menüdeki İstatistikler
  document.getElementById('side-stat-available').textContent = `${available} Araç`;
  document.getElementById('side-stat-maintenance').textContent = `${maintenance} Araç`;
  document.getElementById('side-stat-damaged').textContent = `${damaged} Araç`;
  document.getElementById('nav-vehicle-count').textContent = total;

  // Filtre Sekmelerindeki Sayaçlar
  document.getElementById('count-all').textContent = total;
  document.getElementById('count-musait').textContent = available;
  document.getElementById('count-bakimda').textContent = maintenance;
  document.getElementById('count-agir').textContent = damaged;
}

function renderTable() {
  const tbody = document.getElementById('vehicles-tbody');
  
  // Arama ve filtreleme mantığı
  const filtered = allVehicles.filter(v => {
    const matchesFilter = (currentFilter === 'ALL') || (v.status === currentFilter);
    const searchLower = currentSearch.toLowerCase();
    const matchesSearch = 
      v.plate.toLowerCase().includes(searchLower) ||
      v.brand.toLowerCase().includes(searchLower) ||
      v.model.toLowerCase().includes(searchLower) ||
      v.customer.toLowerCase().includes(searchLower) ||
      v.phone.includes(searchLower);

    return matchesFilter && matchesSearch;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 40px; color: var(--text-secondary);">
          🔍 Eşleşen araç bulunamadı. Lütfen arama kriterini değiştirin.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(v => {
    const activeDamages = v.damages ? v.damages.filter(d => d.status === 'Aktif') : [];
    const repairedDamages = v.damages ? v.damages.filter(d => d.status === 'Onarıldı') : [];

    let damageBadgeHtml = '';
    if (activeDamages.length > 0) {
      damageBadgeHtml = `
        <span class="badge" style="background: var(--color-danger-bg); color: var(--color-danger); border: 1px solid var(--color-danger-border);">
          ⚠️ ${activeDamages.length} Aktif Hasar
        </span>
        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px;">
          ${activeDamages[0].part}
        </div>
      `;
    } else if (repairedDamages.length > 0) {
      damageBadgeHtml = `
        <span class="badge" style="background: var(--color-success-bg); color: var(--color-success); border: 1px solid var(--color-success-border);">
          ✅ Hasarlar Onarıldı
        </span>
      `;
    } else {
      damageBadgeHtml = `<span style="font-size: 12px; color: var(--text-muted);">Hasarsız (Temiz)</span>`;
    }

    return `
      <tr>
        <td>
          <span class="plate-badge">${v.plate}</span>
        </td>
        <td>
          <div class="vehicle-info-cell">
            <strong>${v.brand} ${v.model}</strong>
          </div>
        </td>
        <td>
          <div class="vehicle-info-cell">
            <strong>${v.customer}</strong>
          </div>
        </td>
        <td>
          ${damageBadgeHtml}
        </td>
        <td>
          <select 
            class="status-select status-${v.status.replace(/\s+/g, '')}" 
            onchange="handleStatusChange(${v.id}, this.value, this)"
          >
            <option value="Bakimda" ${v.status === 'Bakimda' ? 'selected' : ''}>Bakımda</option>
            <option value="Agir Hasarli" ${v.status === 'Agir Hasarli' ? 'selected' : ''}>Ağır Hasarlı</option>
            <option value="Musait" ${v.status === 'Musait' ? 'selected' : ''}>Müsait (Hasarı Onar & Teslim Et)</option>
          </select>
        </td>
        <td style="text-align: right;">
          <button class="btn btn-sm btn-outline" onclick="openVehicleDetail(${v.id})">
            İncele & Onar
          </button>
          <button class="btn btn-sm btn-outline" style="color: var(--color-danger);" onclick="deleteVehicle(${v.id}, '${v.plate}')" title="Sil">
            🗑️
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// ---------------- 4. KRİTİK İŞ MANTIĞI: DURUM DEĞİŞTİRME & BAKIMDA OLANLARI KORUMA ----------------
async function handleStatusChange(vehicleId, newStatus, selectElement) {
  const vehicle = allVehicles.find(v => v.id === vehicleId);

  // KULLANICI KURALI: Eğer araç Müsait yapılmak isteniyorsa ama devam eden bakımı varsa ENGELLE & UYARI VER!
  if (newStatus === 'Musait') {
    const ongoingServices = vehicle && vehicle.services 
      ? vehicle.services.filter(s => s.status !== 'Tamamlandı') 
      : [];

    if (ongoingServices.length > 0) {
      // Seçiciyi eski durumuna geri döndür
      if (selectElement) {
        selectElement.value = vehicle.status;
        selectElement.className = `status-select status-${vehicle.status.replace(/\s+/g, '')}`;
      }
      
      const serviceList = ongoingServices.map(s => `• ${s.type} (${s.cost || 'Devam Ediyor'})`).join('\n');
      
      alert(
        `⚠️ ARAÇ HENÜZ BAKIMDADIR!\n\n` +
        `Plaka: ${vehicle.plate} (${vehicle.brand} ${vehicle.model})\n\n` +
        `Bu aracın atölyede henüz tamamlanmamış servis/bakım işlemleri bulunmaktadır:\n${serviceList}\n\n` +
        `⛔ Devam eden bakımı olan bir araç 'Müsait' (Teslime Hazır) durumuna alınamaz!\n\n` +
        `Lütfen araç detayından 'Bakımı Tamamla' butonuna tıklayarak bakımı bitiriniz.`
      );
      return;
    }
  }

  try {
    const response = await fetch(`/api/vehicles/${vehicleId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newStatus })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      if (selectElement && vehicle) {
        selectElement.value = vehicle.status;
        selectElement.className = `status-select status-${vehicle.status.replace(/\s+/g, '')}`;
      }
      alert(`⚠️ İşlem Gerçekleştirilemedi: ${data.error || 'Bilinmeyen hata'}`);
      return;
    }

    if (newStatus === 'Musait' && data.autoRepairedCount > 0) {
      showToast(`✅ Araç 'Müsait' yapıldı! ${data.autoRepairedCount} adet aktif hasar kaydı otomatik olarak ONARILDI olarak güncellendi.`, 'success');
    } else {
      showToast(`Durum güncellendi: ${newStatus}`, 'info');
    }

    // Veritabanından güncel veriyi yeniden çek
    await loadVehiclesFromDatabase();

    // Eğer detay modalı açıksa onu da güncelle
    if (selectedVehicleId === vehicleId) {
      openVehicleDetail(vehicleId);
    }
  } catch (error) {
    console.error('Durum değiştirilemedi:', error);
    showToast('Durum güncellenirken hata oluştu!', 'danger');
  }
}

// ---------------- 5. ARAMA VE FİLTRELEME ----------------
function handleSearch() {
  currentSearch = document.getElementById('search-input').value;
  renderTable();
}

function setFilter(filterType) {
  currentFilter = filterType;
  
  // Tab butonlarının active sınıfını güncelle
  document.querySelectorAll('.filter-tab').forEach(tab => {
    if (tab.dataset.filter === filterType) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });

  renderTable();
}

// ---------------- 6. DETAY MODALINI AÇMA VE DOLDURMA ----------------
function openVehicleDetail(id) {
  const vehicle = allVehicles.find(v => v.id === id);
  if (!vehicle) return;

  selectedVehicleId = id;

  document.getElementById('detail-plate').textContent = vehicle.plate;
  document.getElementById('detail-subtitle').textContent = `${vehicle.brand} ${vehicle.model} (${vehicle.year}) • Müşteri: ${vehicle.customer}`;
  
  document.getElementById('spec-year').textContent = `${vehicle.year} Model`;
  document.getElementById('spec-km').textContent = vehicle.mileage;
  document.getElementById('spec-fuel').textContent = `${vehicle.fuel_type} / ${vehicle.transmission}`;
  document.getElementById('spec-phone').textContent = vehicle.phone;
  document.getElementById('spec-vin').textContent = vehicle.vin;

  // Durum seçici ve dinamik renk
  const statusSelect = document.getElementById('detail-status-select');
  statusSelect.value = vehicle.status;
  updateDetailStatusColor(vehicle.status);

  // Hasar listesi
  const damagesContainer = document.getElementById('detail-damages-list');
  if (!vehicle.damages || vehicle.damages.length === 0) {
    damagesContainer.innerHTML = '<p style="font-size: 12px; color: var(--text-muted); padding: 10px 0;">Bu araçta kayıtlı hasar bulunmuyor.</p>';
  } else {
    damagesContainer.innerHTML = vehicle.damages.map(d => `
      <div class="damage-item-card ${d.status === 'Aktif' ? 'is-active' : 'is-repaired'}">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
          <strong>${d.part}</strong>
          <div>
            <span class="badge">${d.severity} Hasar</span>
            <span class="badge" style="margin-left: 5px;">${d.status === 'Onarıldı' ? '✅ Onarıldı' : '⚠️ Aktif'}</span>
          </div>
        </div>
        <p style="font-size: 12px; margin-bottom: 5px;">${d.description}</p>
        <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary);">
          <span>Kayıt: ${d.reported_date} ${d.repaired_date ? '• Onarım: ' + d.repaired_date : ''}</span>
          ${d.status === 'Aktif' ? `<button class="btn btn-sm btn-primary" onclick="repairDamage(${d.id})">Hasarı Onar</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  // Servis geçmişi listesi (Tamamlandı / Devam Ediyor rozeti ve Bakımı Tamamla butonu eklendi)
  const servicesContainer = document.getElementById('detail-services-list');
  if (!vehicle.services || vehicle.services.length === 0) {
    servicesContainer.innerHTML = '<p style="font-size: 12px; color: var(--text-muted); padding: 10px 0;">Kayıtlı servis geçmişi yok.</p>';
  } else {
    servicesContainer.innerHTML = vehicle.services.map(s => {
      const isDone = s.status === 'Tamamlandı';
      const statusBadge = isDone 
        ? '<span class="service-status-badge service-status-completed">✅ Tamamlandı</span>' 
        : '<span class="service-status-badge service-status-ongoing">🟡 Devam Ediyor</span>';
      
      const completeBtn = !isDone 
        ? `<button class="btn-complete-service" onclick="completeService(${s.id})">✅ Bakımı Tamamla & Teslime Hazırla</button>`
        : '';

      return `
        <div class="service-item-card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <strong>🔧 ${s.type}</strong>
              ${statusBadge}
            </div>
            <span style="font-weight: 700; font-size: 12px;">${s.cost}</span>
          </div>
          <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px;">${s.details}</p>
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: var(--text-muted);">
            <span>📅 ${s.date} ${s.technician ? '• ' + s.technician : ''}</span>
            ${completeBtn}
          </div>
        </div>
      `;
    }).join('');
  }

  document.getElementById('detail-modal').classList.add('open');
}

function closeDetailModal() {
  document.getElementById('detail-modal').classList.remove('open');
  selectedVehicleId = null;
}

function handleDetailStatusChange() {
  const select = document.getElementById('detail-status-select');
  const newStatus = select.value;
  const vehicle = allVehicles.find(v => v.id === selectedVehicleId);

  // KULLANICI KURALI: Eğer araç Müsait yapılmak isteniyorsa ama devam eden bakımı varsa ENGELLE & UYARI VER!
  if (newStatus === 'Musait' && vehicle) {
    const ongoingServices = vehicle.services 
      ? vehicle.services.filter(s => s.status !== 'Tamamlandı') 
      : [];

    if (ongoingServices.length > 0) {
      // Seçiciyi eski durumuna geri döndür
      select.value = vehicle.status;
      updateDetailStatusColor(vehicle.status);

      const serviceList = ongoingServices.map(s => `• ${s.type} (${s.cost || 'Devam Ediyor'})`).join('\n');

      alert(
        `⚠️ ARAÇ HENÜZ BAKIMDADIR!\n\n` +
        `Plaka: ${vehicle.plate} (${vehicle.brand} ${vehicle.model})\n\n` +
        `Bu aracın atölyede henüz tamamlanmamış servis/bakım işlemleri bulunmaktadır:\n${serviceList}\n\n` +
        `⛔ Devam eden bakımı olan bir araç 'Müsait' (Teslime Hazır) durumuna alınamaz!\n\n` +
        `Lütfen aşağıdaki 'Bakımı Tamamla & Teslime Hazırla' butonuna tıklayarak işlemi tamamlayınız.`
      );
      return;
    }
  }

  updateDetailStatusColor(newStatus);
  if (selectedVehicleId) {
    handleStatusChange(selectedVehicleId, newStatus, select);
  }
}

// ---------------- 7. YENİ HASAR VE YENİ SERVİS EKLEME ----------------
function toggleAddDamageForm() {
  const form = document.getElementById('inline-damage-form');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

async function submitNewDamage() {
  const part = document.getElementById('new-dmg-part').value.trim();
  const severity = document.getElementById('new-dmg-severity').value;
  const cost = document.getElementById('new-dmg-cost').value.trim();
  const desc = document.getElementById('new-dmg-desc').value.trim();

  if (!part) {
    alert('Lütfen hasarlı parçayı yazın.');
    return;
  }

  try {
    await fetch('/api/damages', {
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

    showToast('Yeni hasar kaydı SQLite veritabanına eklendi.', 'warning');
    toggleAddDamageForm();
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
  }
}

async function repairDamage(damageId) {
  try {
    await fetch(`/api/damages/${damageId}/repair`, { method: 'PUT' });
    showToast('Hasar onarıldı olarak kaydedildi.', 'success');
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
  }
}

function toggleAddServiceForm() {
  const form = document.getElementById('inline-service-form');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

async function submitNewService() {
  const type = document.getElementById('new-srv-type').value.trim();
  const cost = document.getElementById('new-srv-cost').value.trim();
  const details = document.getElementById('new-srv-details').value.trim();

  if (!type) {
    alert('Lütfen servis işlemini yazın.');
    return;
  }

  try {
    await fetch('/api/services', {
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

    showToast('Yeni servis kaydı işlendi.', 'success');
    toggleAddServiceForm();
    await loadVehiclesFromDatabase();
    openVehicleDetail(selectedVehicleId);
  } catch (error) {
    console.error(error);
  }
}

// ---------------- 8. ARAÇ MARKA VE MODEL KATALOĞU (SEÇMELİ VE YAZMALI) ----------------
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

  const brands = Object.keys(CAR_CATALOG).sort((a, b) => a.localeCompare('tr'));
  brandSelect.innerHTML = `
    <option value="">-- Marka Seçiniz (${brands.length} Marka) --</option>
    ${brands.map(b => `<option value="${b}">${b}</option>`).join('')}
    <option value="__MANUAL__">✏️ Diğer (Listede Yoksa Elle Yaz)...</option>
  `;

  resetModelSelect();
}

function resetModelSelect() {
  const modelSelect = document.getElementById('add-model-select');
  if (!modelSelect) return;
  modelSelect.disabled = true;
  modelSelect.innerHTML = '<option value="">-- Önce Marka Seçiniz --</option>';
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
    if (toggleBtn) toggleBtn.textContent = '📋 Listeden Seç';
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
  if (modelToggle) modelToggle.textContent = '✏️ Elle Yaz';

  modelSelect.innerHTML = `
    <option value="">-- Model Seçiniz (${models.length} Model) --</option>
    ${models.map(m => `<option value="${m}">${m}</option>`).join('')}
    <option value="__MANUAL__">✏️ Diğer (Listede Yoksa Elle Yaz)...</option>
  `;
}

function onModelSelectChange(model) {
  if (model === '__MANUAL__') {
    toggleModelMode(true);
  }
}

function toggleBrandMode(forceManual = null) {
  const brandSelect = document.getElementById('add-brand-select');
  const brandInput = document.getElementById('add-brand-input');
  const toggleBtn = document.getElementById('btn-toggle-brand');

  if (forceManual !== null) {
    isBrandManualMode = forceManual;
  } else {
    isBrandManualMode = !isBrandManualMode;
  }

  if (isBrandManualMode) {
    brandSelect.style.display = 'none';
    brandInput.style.display = 'block';
    brandInput.focus();
    if (toggleBtn) toggleBtn.textContent = '📋 Listeden Seç';
    enableModelForManual();
  } else {
    brandSelect.style.display = 'block';
    brandInput.style.display = 'none';
    if (brandSelect.value === '__MANUAL__') brandSelect.value = '';
    if (toggleBtn) toggleBtn.textContent = '✏️ Elle Yaz';
    if (brandSelect.value) {
      onBrandSelectChange(brandSelect.value);
    } else {
      resetModelSelect();
    }
  }
}

function toggleModelMode(forceManual = null) {
  const modelSelect = document.getElementById('add-model-select');
  const modelInput = document.getElementById('add-model-input');
  const toggleBtn = document.getElementById('btn-toggle-model');

  if (forceManual !== null) {
    isModelManualMode = forceManual;
  } else {
    isModelManualMode = !isModelManualMode;
  }

  if (isModelManualMode) {
    modelSelect.style.display = 'none';
    modelInput.style.display = 'block';
    modelInput.focus();
    if (toggleBtn) toggleBtn.textContent = '📋 Listeden Seç';
  } else {
    modelSelect.style.display = 'block';
    modelInput.style.display = 'none';
    if (modelSelect.value === '__MANUAL__') modelSelect.value = '';
    if (toggleBtn) toggleBtn.textContent = '✏️ Elle Yaz';
  }
}

function enableModelForManual() {
  const modelSelect = document.getElementById('add-model-select');
  if (modelSelect) {
    modelSelect.disabled = false;
    modelSelect.innerHTML = `
      <option value="">-- Model Seçiniz veya Elle Yazın --</option>
      <option value="__MANUAL__">✏️ Modeli Elle Yaz...</option>
    `;
  }
}

// ---------------- 9. YENİ ARAÇ MODALI VE FORM GÖNDERİMİ ----------------
function openAddModal() {
  initCarCatalog();
  isBrandManualMode = false;
  isModelManualMode = false;

  const brandSelect = document.getElementById('add-brand-select');
  const brandInput = document.getElementById('add-brand-input');
  const modelSelect = document.getElementById('add-model-select');
  const modelInput = document.getElementById('add-model-input');
  const btnBrand = document.getElementById('btn-toggle-brand');
  const btnModel = document.getElementById('btn-toggle-model');

  if (brandSelect) { brandSelect.style.display = 'block'; brandSelect.value = ''; }
  if (brandInput) { brandInput.style.display = 'none'; brandInput.value = ''; }
  if (modelSelect) { modelSelect.style.display = 'block'; modelSelect.value = ''; modelSelect.disabled = true; }
  if (modelInput) { modelInput.style.display = 'none'; modelInput.value = ''; }
  if (btnBrand) btnBrand.textContent = '✏️ Elle Yaz';
  if (btnModel) btnModel.textContent = '✏️ Elle Yaz';

  document.getElementById('add-modal').classList.add('open');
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
    alert('Lütfen araç markasını listeden seçin veya elle yazın.');
    return;
  }

  const year = document.getElementById('add-year').value;
  const status = document.getElementById('add-status').value;
  const mileage = document.getElementById('add-mileage').value.trim();
  const customer = document.getElementById('add-customer').value.trim();
  const phone = document.getElementById('add-phone').value.trim();

  const hasDamage = document.getElementById('add-has-damage').checked;
  const damagePart = hasDamage ? document.getElementById('add-damage-part').value.trim() : null;
  const damageSeverity = hasDamage ? document.getElementById('add-damage-severity').value : null;
  const damageDesc = hasDamage ? document.getElementById('add-damage-desc').value.trim() : null;

  try {
    const res = await fetch('/api/vehicles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plate,
        brand,
        model: model || 'Standart',
        year,
        status,
        mileage,
        customer,
        phone,
        damage_part: damagePart,
        damage_severity: damageSeverity,
        damage_desc: damageDesc
      })
    });

    if (res.ok) {
      showToast(`${plate} plakalı araç SQLite veritabanına başarıyla eklendi!`, 'success');
      closeAddModal();
      await loadVehiclesFromDatabase();
    }
  } catch (error) {
    console.error(error);
    showToast('Araç kaydedilirken hata oluştu!', 'danger');
  }
}

// ---------------- 9. ARAÇ SİLME ----------------
async function deleteVehicle(id, plate) {
  if (confirm(`${plate} plakalı aracı ve tüm geçmişini silmek istediğinize emin misiniz?`)) {
    try {
      await fetch(`/api/vehicles/${id}`, { method: 'DELETE' });
      showToast(`${plate} silindi.`, 'info');
      await loadVehiclesFromDatabase();
    } catch (error) {
      console.error(error);
    }
  }
}

// ---------------- 10. CANLI BİLDİRİM KUTULARI (TOAST) ----------------
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${type === 'success' ? '✅' : type === 'warning' ? '⚠️' : 'ℹ️'}</span>
    <div>${message}</div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ---------------- 11. KİŞİLER & MÜŞTERİ YÖNETİMİ MANTIĞI ----------------
let currentCustomerSearch = '';
let currentCustomerFilter = 'ALL';

// Araçları kişilere (müşteri adına) göre gruplar
function getGroupedCustomers() {
  const map = new Map();

  allVehicles.forEach(v => {
    const rawName = (v.customer || 'İsimsiz Müşteri').trim();
    const phone = (v.phone || '').trim();
    const key = rawName.toLowerCase();

    if (!map.has(key)) {
      map.set(key, {
        name: rawName,
        phone: phone || 'Telefon belirtilmemiş',
        vehicles: []
      });
    }
    map.get(key).vehicles.push(v);
  });

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

// Kişiler sekmesini arayüze basar
function renderCustomers() {
  const customersGrid = document.getElementById('customers-grid');
  const allGrouped = getGroupedCustomers();

  // Sol menüdeki Kişiler rozeti ve üst istatistikler
  const navCustomerCount = document.getElementById('nav-customer-count');
  if (navCustomerCount) navCustomerCount.textContent = allGrouped.length;

  const totalCountEl = document.getElementById('cust-stat-total');
  if (totalCountEl) totalCountEl.textContent = allGrouped.length;

  const countAllEl = document.getElementById('cust-count-all');
  if (countAllEl) countAllEl.textContent = allGrouped.length;

  const activeCount = allGrouped.filter(c => c.vehicles.some(v => v.status === 'Bakimda' || v.status === 'Agir Hasarli')).length;
  const multiCount = allGrouped.filter(c => c.vehicles.length > 1).length;

  const countActiveEl = document.getElementById('cust-count-active');
  const countMultiEl = document.getElementById('cust-count-multi');
  if (countActiveEl) countActiveEl.textContent = activeCount;
  if (countMultiEl) countMultiEl.textContent = multiCount;

  if (!customersGrid) return;

  // Filtreleme
  let filtered = allGrouped;
  if (currentCustomerFilter === 'WITH_ACTIVE') {
    filtered = filtered.filter(c => c.vehicles.some(v => v.status === 'Bakimda' || v.status === 'Agir Hasarli'));
  } else if (currentCustomerFilter === 'MULTI') {
    filtered = filtered.filter(c => c.vehicles.length > 1);
  }

  // Arama filtresi
  if (currentCustomerSearch) {
    const q = currentCustomerSearch.toLowerCase();
    filtered = filtered.filter(c => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q));
  }

  if (filtered.length === 0) {
    customersGrid.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 48px 20px; text-align: center; background: var(--bg-card); border: 1px dashed var(--border-color); border-radius: 14px;">
        <div style="font-size: 38px; margin-bottom: 12px;">👤</div>
        <h3 style="font-size: 16px; margin-bottom: 6px; color: var(--text-primary);">Arama kriterine uygun kişi bulunamadı</h3>
        <p style="font-size: 13px; color: var(--text-secondary);">Arama terimini değiştirin veya filtreyi sıfırlayın.</p>
      </div>
    `;
    return;
  }

  customersGrid.innerHTML = filtered.map(c => {
    // İsim baş harflerinden avatar oluştur
    const parts = c.name.split(' ').filter(Boolean);
    const initials = parts.length > 1 
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : (parts[0] ? parts[0].slice(0, 2).toUpperCase() : 'TZ');

    // Bu kişiye ait araçların sade listesi (Yalnızca Plaka, Müsaitlik Durumu ve İncele Butonu)
    const vehiclesHtml = c.vehicles.map(v => {
      let statusBadge = '';
      if (v.status === 'Musait') {
        statusBadge = '<span class="status-badge status-musait">Müsait</span>';
      } else if (v.status === 'Bakimda') {
        statusBadge = '<span class="status-badge status-bakimda">Bakımda</span>';
      } else {
        statusBadge = '<span class="status-badge status-agir">Ağır Hasarlı</span>';
      }

      return `
        <div class="cust-vehicle-item">
          <span class="plate-badge">${v.plate}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${statusBadge}
            <button class="btn btn-sm btn-outline" onclick="openVehicleDetail(${v.id})" title="Araç Detaylarını İncele">
              İncele
            </button>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="customer-card">
        <div class="customer-header">
          <div class="customer-avatar">${initials}</div>
          <div class="customer-info">
            <h4 class="customer-name" title="${c.name}">${c.name}</h4>
            <div class="customer-phone">${c.phone}</div>
          </div>
          <span class="badge" style="background: var(--accent-blue-light); color: var(--accent-blue); font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 20px;">
            ${c.vehicles.length} Araç
          </span>
        </div>

        <div class="customer-vehicles-title">
          <span>Kayıtlı Araçları</span>
          <span>${c.vehicles.length} Araç</span>
        </div>

        <div class="customer-vehicles-list">
          ${vehiclesHtml}
        </div>

        <div style="margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border-color);">
          <button class="btn btn-sm btn-outline" onclick="filterCustomerInVehicles('${c.name.replace(/'/g, "\\'")}')" style="font-size: 11px; padding: 6px 12px; width: 100%; justify-content: center;">
            Araç Yönetiminde Filtrele →
          </button>
        </div>
      </div>
    `;
  }).join('');
}

// Kişi arama kutusu tetikleyicisi
function handleCustomerSearch() {
  const input = document.getElementById('customer-search-input');
  currentCustomerSearch = input ? input.value.trim() : '';
  renderCustomers();
}

// Kişi filtre sekmeleri (Tümü, Aktif Olanlar, Çoklu)
function setCustomerFilter(filterType) {
  currentCustomerFilter = filterType;
  document.querySelectorAll('[data-cust-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-cust-filter') === filterType);
  });
  renderCustomers();
}

// Kişinin üzerine tıklayınca Araç Yönetiminde onu arayıp göster
function filterCustomerInVehicles(customerName) {
  switchView('vehicles');
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.value = customerName;
    handleSearch();
  }
}

// ---------------- 12. DİNAMİK DURUM RENKLERİ VE BAKIM TAMAMLAMA ----------------
function updateDetailStatusColor(status) {
  const select = document.getElementById('detail-status-select');
  if (!select) return;

  select.classList.remove('status-style-musait', 'status-style-bakimda', 'status-style-agir');

  if (status === 'Musait') {
    select.classList.add('status-style-musait');
  } else if (status === 'Bakimda') {
    select.classList.add('status-style-bakimda');
  } else if (status === 'Agir Hasarli') {
    select.classList.add('status-style-agir');
  }
}

// Bakımı Tek Tıkla Tamamla & Teslime Hazırla
async function completeService(serviceId) {
  try {
    const res = await fetch(`/api/services/${serviceId}/complete`, { method: 'PUT' });
    if (res.ok) {
      showToast('✅ Bakım başarıyla tamamlandı ve iş emri kapatıldı!', 'success');
      await loadVehiclesFromDatabase();
      if (selectedVehicleId) {
        const vehicle = allVehicles.find(v => v.id === selectedVehicleId);
        const ongoing = vehicle && vehicle.services ? vehicle.services.filter(s => s.status !== 'Tamamlandı') : [];
        if (ongoing.length === 0 && vehicle && vehicle.status !== 'Musait') {
          if (confirm('🎉 Bu aracın tüm atölye bakımları başarıyla tamamlandı!\n\nAraç durumunu şimdi "Müsait" (Teslime Hazır) yapmak ister misiniz?')) {
            await handleStatusChange(selectedVehicleId, 'Musait');
          }
        }
        openVehicleDetail(selectedVehicleId);
      }
    }
  } catch (err) {
    console.error('Servis tamamlama hatası:', err);
    showToast('Servis güncellenirken hata oluştu!', 'danger');
  }
}

// ---------------- 13. HIZLI HAZIR ŞABLONLAR (PRESETS) ----------------
function applyServicePreset(key) {
  const typeEl = document.getElementById('new-srv-type');
  const costEl = document.getElementById('new-srv-cost');
  const detailsEl = document.getElementById('new-srv-details');
  if (!key || !typeEl || !costEl || !detailsEl) return;

  const presets = {
    '15k': {
      type: '15.000 km Standart Periyodik Bakım',
      cost: '4.500 ₺',
      details: 'Motor yağı (5W-30 Tam Sentetik), yağ filtresi, hava filtresi ve polen filtresi değişimi yapıldı. Sıvı seviyeleri kontrol edildi.'
    },
    '60k': {
      type: '60.000 km Ağır Periyodik Bakım',
      cost: '14.500 ₺',
      details: 'Triger seti/kayışı, devirdaim pompası, fren hidroliği, bujiler ve tüm filtreler yenilendi. Test sürüşü tamamlandı.'
    },
    '100k': {
      type: '100.000 km Genel Revizyon Bakımı',
      cost: '18.000 ₺',
      details: 'Otomatik şanzıman yağı ve filtresi, V-kayışı, antifriz sıvısı değişti. Alt takım tork kontrolleri yapıldı.'
    },
    '300k': {
      type: '300.000 km Kapsamlı Bakım & Revizyon',
      cost: '28.500 ₺',
      details: '300.000 km ağır bakım paketi uygulandı: Enjektör temizliği, partikül filtresi (DPF) rejenerasyonu, turbo basınç testi, tüm kayış ve filtreler sıfırlandı.'
    },
    'brake': {
      type: 'Fren Sistemi Revizyonu & Balata Değişimi',
      cost: '3.800 ₺',
      details: 'Ön ve arka fren balataları yenilendi, fren diskleri taşlandı ve fren hidrolik yağı tazelendi.'
    },
    'ac': {
      type: 'Klima Bakımı & Gaz Dolumu',
      cost: '2.200 ₺',
      details: 'Klima gazı vakumlanıp R134a gazı basıldı, polen filtresi değişti ve ozonla antibakteriyel klima kanal temizliği yapıldı.'
    },
    'front': {
      type: 'Ön Takım, Salıncak & Amortisör Bakımı',
      cost: '8.500 ₺',
      details: 'Ön salıncak burçları, rot başları, Z-rotlar ve amortisör takozları yenilendi. Rot-balans ayarı tamamlandı.'
    },
    'checkup': {
      type: 'Genel Ekspertiz Kabul & Detaylı Check-Up',
      cost: '3.000 ₺',
      details: '101 nokta mekanik, elektronik arıza teşhis cihazı ve boya mikron ölçüm kontrolleri eksiksiz tamamlandı.'
    }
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
    'bumper_scratch': { part: 'Ön / Arka Tampon', sev: 'Hafif', cost: '2.500 ₺', desc: 'Tampon köşesinde sürtme ve çizik mevcut. Lokal boya ve plastik onarım yapıldı.' },
    'fender_dent': { part: 'Çamurluk', sev: 'Orta', cost: '3.500 ₺', desc: 'Çamurluk sacında göçük ve sürtme hasarı var. Boyasız göçük düzeltme (PDR) uygulandı.' },
    'hood_stone': { part: 'Motor Kaputu', sev: 'Hafif', cost: '3.000 ₺', desc: 'Ön kaputta taş vurukları ve hafif ezilme mevcut. Mikron boya koruma ve rötuş yapıldı.' },
    'door_park': { part: 'Kapı Sacı', sev: 'Orta', cost: '4.000 ₺', desc: 'Otopark sürtmesi kaynaklı sac ezilmesi. Kordon düzeltme ve lokal boya uygulandı.' },
    'heavy_crash': { part: 'Ön Panel, Şasi ve Karoser', sev: 'Ağır', cost: '45.000 ₺', desc: 'Ön çarpışma hasarı sonucu şasi ucu ve travers eğikliği. Robot tezgahında düzeltildi.' },
    'mechanic_wear': { part: 'Mekanik & Yürüyen Aksam', sev: 'Orta', cost: '7.500 ₺', desc: 'Periyodik kontrollerde mekanik aşınma ve sürtünme arızası tespit edildi. Parça revizyonu yapıldı.' }
  };

  if (presets[key]) {
    partEl.value = presets[key].part;
    if (sevEl) sevEl.value = presets[key].sev;
    if (costEl) costEl.value = presets[key].cost;
    if (descEl) descEl.value = presets[key].desc;
  }
}

// ---------------- 14. GEÇMİŞ ARABA TAMİRLERİ VE SERVİS YÖNETİMİ ----------------
let currentHistorySearch = '';
let currentHistoryFilter = 'ALL';

function renderHistory() {
  const tbody = document.getElementById('history-tbody');
  if (!tbody) return;

  // Tüm araçlardan servis hareketlerini topla
  const allServices = [];
  allVehicles.forEach(v => {
    if (v.services) {
      v.services.forEach(s => {
        allServices.push({
          ...s,
          vehiclePlate: v.plate,
          vehicleBrand: v.brand,
          vehicleModel: v.model,
          vehicleCustomer: v.customer,
          vehiclePhone: v.phone,
          vehicleStatus: v.status,
          vehicleId: v.id
        });
      });
    }
  });

  // Sayaçları güncelle
  const total = allServices.length;
  const completed = allServices.filter(s => s.status === 'Tamamlandı').length;
  const ongoing = allServices.filter(s => s.status !== 'Tamamlandı').length;

  const statTotalEl = document.getElementById('hist-stat-total');
  if (statTotalEl) statTotalEl.textContent = total;
  const countAllEl = document.getElementById('hist-count-all');
  if (countAllEl) countAllEl.textContent = total;
  const countCompEl = document.getElementById('hist-count-completed');
  if (countCompEl) countCompEl.textContent = completed;
  const countOngEl = document.getElementById('hist-count-ongoing');
  if (countOngEl) countOngEl.textContent = ongoing;
  const navCountEl = document.getElementById('nav-history-count');
  if (navCountEl) navCountEl.textContent = total;

  // Filtreleme
  let filtered = allServices;
  if (currentHistoryFilter === 'Tamamlandı') {
    filtered = filtered.filter(s => s.status === 'Tamamlandı');
  } else if (currentHistoryFilter === 'Devam Ediyor') {
    filtered = filtered.filter(s => s.status !== 'Tamamlandı');
  }

  // Arama
  if (currentHistorySearch) {
    const q = currentHistorySearch.toLowerCase();
    filtered = filtered.filter(s =>
      s.vehiclePlate.toLowerCase().includes(q) ||
      s.vehicleCustomer.toLowerCase().includes(q) ||
      s.vehicleBrand.toLowerCase().includes(q) ||
      s.vehicleModel.toLowerCase().includes(q) ||
      s.type.toLowerCase().includes(q) ||
      (s.details && s.details.toLowerCase().includes(q)) ||
      (s.technician && s.technician.toLowerCase().includes(q))
    );
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 40px; color: var(--text-secondary);">
          🔍 Kriterlere uygun tamir veya servis hareketi bulunamadı.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(s => {
    const isDone = s.status === 'Tamamlandı';
    const statusBadge = isDone
      ? '<span class="service-status-badge service-status-completed">✅ Tamamlandı</span>'
      : '<span class="service-status-badge service-status-ongoing">🟡 Devam Ediyor</span>';

    return `
      <tr>
        <td>
          <span style="font-size: 12px; font-weight: 600; color: var(--text-secondary); white-space: nowrap;">📅 ${s.date}</span>
        </td>
        <td>
          <span class="plate-badge">${s.vehiclePlate}</span>
        </td>
        <td>
          <div style="font-weight: 700; font-size: 13px;">${s.vehicleBrand} ${s.vehicleModel}</div>
          <div style="display: flex; align-items: center; gap: 6px; margin-top: 3px;">
            <span style="font-size: 11px; color: var(--text-secondary);">${s.vehicleCustomer}</span>
            <span class="status-badge status-${(s.vehicleStatus || 'Musait').replace(/\s+/g, '')}" style="font-size: 10px; padding: 1px 6px;">
              ${s.vehicleStatus === 'Musait' ? 'Müsait' : s.vehicleStatus === 'Bakimda' ? 'Bakımda' : 'Ağır Hasarlı'}
            </span>
          </div>
        </td>
        <td>
          <strong>🔧 ${s.type}</strong>
        </td>
        <td>
          <span style="font-weight: 800; font-size: 13px; color: var(--text-primary);">${s.cost}</span>
        </td>
        <td>
          ${statusBadge}
        </td>
        <td style="max-width: 260px; font-size: 12px; color: var(--text-secondary); line-height: 1.4;">
          ${s.details}
        </td>
        <td>
          <span style="font-size: 12px; color: var(--text-secondary); white-space: nowrap;">👤 ${s.technician || 'Atölye'}</span>
        </td>
        <td style="text-align: right; white-space: nowrap;">
          <button class="btn btn-sm btn-outline" onclick="openVehicleDetail(${s.vehicleId})">
            İncele
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function handleHistorySearch() {
  const input = document.getElementById('history-search-input');
  currentHistorySearch = input ? input.value.trim() : '';
  renderHistory();
}

function setHistoryFilter(filterType) {
  currentHistoryFilter = filterType;
  document.querySelectorAll('[data-hist-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-hist-filter') === filterType);
  });
  renderHistory();
}

