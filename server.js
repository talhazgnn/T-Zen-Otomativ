const express = require('express');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = 3001; // Port 3001 to avoid conflicting with next dev on 3000

// Middleware for JSON and static files
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Initialize SQLite database
const db = new DatabaseSync(path.join(__dirname, 'garage.db'));

// Create SQL Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plate TEXT UNIQUE NOT NULL,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    status TEXT NOT NULL,
    customer TEXT NOT NULL,
    phone TEXT NOT NULL,
    vin TEXT NOT NULL,
    mileage TEXT NOT NULL,
    fuel_type TEXT NOT NULL,
    transmission TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS damages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    part TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL,
    reported_date TEXT NOT NULL,
    repaired_date TEXT,
    cost_estimate TEXT,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    cost TEXT NOT NULL,
    status TEXT NOT NULL,
    details TEXT NOT NULL,
    technician TEXT,
    FOREIGN KEY(vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  );
`);

// Seed 34 initial vehicles if database is empty
const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicles').get().count;

if (vehicleCount === 0) {
  console.log('📦 Veritabanı boş, 34 gerçekçi araç kaydı SQLite veritabanına ekleniyor...');

  const seedVehicles = [
    { plate: "34 ABC 123", brand: "Volkswagen", model: "Golf 1.5 TSI", year: 2021, status: "Bakimda", customer: "Ahmet Yılmaz", phone: "0532 555 12 34", vin: "WVWZZZAUZMW098124", mileage: "68.500 km", fuel_type: "Benzin", transmission: "Otomatik (DSG)" },
    { plate: "06 DEF 456", brand: "Ford", model: "Focus 1.5 EcoBlue", year: 2020, status: "Agir Hasarli", customer: "Ayşe Demir", phone: "0544 321 98 76", vin: "WF0SXXGCHS8829103", mileage: "112.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "35 GHI 789", brand: "Renault", model: "Megane Sedan 1.3 TCe", year: 2022, status: "Musait", customer: "Mehmet Kaya", phone: "0505 456 78 90", vin: "VF1RFB00898231456", mileage: "45.000 km", fuel_type: "Benzin", transmission: "Otomatik (EDC)" },
    { plate: "16 JKL 012", brand: "Honda", model: "Civic 1.5 VTEC Turbo", year: 2023, status: "Musait", customer: "Fatma Şahin", phone: "0533 999 11 22", vin: "SHHFK776994112001", mileage: "24.000 km", fuel_type: "Benzin", transmission: "Otomatik (CVT)" },
    { plate: "34 BCD 456", brand: "Fiat", model: "Egea 1.3 MultiJet", year: 2022, status: "Bakimda", customer: "Mustafa Çelik", phone: "0534 222 33 44", vin: "NM435600008891234", mileage: "84.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "06 ANK 789", brand: "Toyota", model: "Corolla 1.5 Vision", year: 2021, status: "Musait", customer: "Hüseyin Arslan", phone: "0542 333 44 55", vin: "NMTBZ3BE40R045129", mileage: "52.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "35 IZM 101", brand: "BMW", model: "320i Sedan M Sport", year: 2020, status: "Agir Hasarli", customer: "Caner Aydın", phone: "0530 444 55 66", vin: "WBA5R11030FM88123", mileage: "78.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "07 ANT 202", brand: "Mercedes-Benz", model: "C200 4MATIC AMG", year: 2022, status: "Musait", customer: "Bülent Yurt", phone: "0535 555 66 77", vin: "W1K2050431F987654", mileage: "36.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "41 KOC 303", brand: "Renault", model: "Clio 1.0 TCe Touch", year: 2023, status: "Bakimda", customer: "Emine Koçak", phone: "0553 666 77 88", vin: "VF1RJA00468901234", mileage: "19.500 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "16 BUR 404", brand: "Peugeot", model: "3008 1.5 BlueHDi", year: 2021, status: "Musait", customer: "Murat Taş", phone: "0541 777 88 99", vin: "VF3MCYHZUJS119045", mileage: "62.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "34 MNO 505", brand: "Audi", model: "A4 2.0 TDI Design", year: 2019, status: "Agir Hasarli", customer: "Oğuzhan Güneş", phone: "0531 888 99 00", vin: "WAUZZZF45KA092314", mileage: "135.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "06 OST 606", brand: "Ford", model: "Transit Custom 2.0", year: 2022, status: "Bakimda", customer: "Tekin Nakliyat", phone: "0312 333 44 55", vin: "WF0YXXTTGYNP67123", mileage: "148.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "35 KSK 707", brand: "Hyundai", model: "Tucson 1.6 T-GDI", year: 2023, status: "Musait", customer: "Selin Polat", phone: "0536 999 00 11", vin: "TMAJE81ABPJ049182", mileage: "14.800 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "54 SKR 808", brand: "Volkswagen", model: "Passat 2.0 TDI", year: 2018, status: "Bakimda", customer: "Ahmet Yılmaz", phone: "0532 555 12 34", vin: "WVWZZZ3CZJE102948", mileage: "185.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "01 ADA 909", brand: "Skoda", model: "Octavia 1.5 e-TEC", year: 2022, status: "Musait", customer: "Deniz Kaplan", phone: "0555 222 33 44", vin: "TMBJR7NX0NY039481", mileage: "41.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "34 XYZ 111", brand: "Dacia", model: "Duster 1.3 TCe 4x4", year: 2021, status: "Agir Hasarli", customer: "Erdem Korkmaz", phone: "0537 333 44 55", vin: "VF1HSD00867891234", mileage: "72.000 km", fuel_type: "Benzin", transmission: "Manuel" },
    { plate: "07 ALN 222", brand: "Opel", model: "Corsa 1.2 Turbo", year: 2022, status: "Bakimda", customer: "Zeynep Uçar", phone: "0545 444 55 66", vin: "W0V000068N4091823", mileage: "31.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "26 ESK 333", brand: "Volvo", model: "XC40 B4 AWD", year: 2023, status: "Musait", customer: "Kerem Aksoy", phone: "0538 555 66 77", vin: "YV1XZK9VDM2091823", mileage: "22.000 km", fuel_type: "Mild Hybrid", transmission: "Otomatik" },
    { plate: "34 IST 444", brand: "Fiat", model: "Doblo Combi 1.6", year: 2020, status: "Bakimda", customer: "Mehmet Kaya", phone: "0505 456 78 90", vin: "ZFA26300009871234", mileage: "165.000 km", fuel_type: "Dizel", transmission: "Manuel" },
    { plate: "42 KON 555", brand: "Toyota", model: "Yaris 1.5 Hybrid", year: 2022, status: "Musait", customer: "Süheyla Çetin", phone: "0546 777 88 99", vin: "VNKKH3D320A091823", mileage: "38.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "55 SAM 666", brand: "Nissan", model: "Qashqai 1.3 DIG-T", year: 2021, status: "Bakimda", customer: "Hakan Bilgin", phone: "0532 888 99 00", vin: "SJNFAAEP2U1049182", mileage: "58.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 GOL 777", brand: "BMW", model: "520d xDrive", year: 2019, status: "Agir Hasarli", customer: "Barış Koç", phone: "0533 111 22 33", vin: "WBAJC51060G901823", mileage: "142.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "35 ALS 888", brand: "Volkswagen", model: "Polo 1.0 TSI", year: 2023, status: "Musait", customer: "Ece Yılmaz", phone: "0542 222 33 44", vin: "WVWZZZAWZPY019283", mileage: "18.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "61 TRB 999", brand: "Hyundai", model: "i20 1.4 MPI", year: 2020, status: "Bakimda", customer: "Onur Hacıoğlu", phone: "0535 333 44 55", vin: "NLHBC51CADZ091823", mileage: "77.000 km", fuel_type: "Benzin", transmission: "Manuel" },
    { plate: "34 PRO 123", brand: "Mercedes-Benz", model: "E220d", year: 2021, status: "Musait", customer: "Cemil Bozkurt", phone: "0530 555 77 88", vin: "W1K2130041A901823", mileage: "85.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "20 DNL 234", brand: "Kia", model: "Sportage 1.6 CRDi", year: 2022, status: "Bakimda", customer: "Veli Karaca", phone: "0554 444 66 77", vin: "U5YPH815ENL091823", mileage: "54.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "16 INK 345", brand: "Skoda", model: "Superb 2.0 TDI", year: 2020, status: "Agir Hasarli", customer: "Kemal Güçlü", phone: "0543 555 88 99", vin: "TMBAJ9NP5L7091823", mileage: "118.000 km", fuel_type: "Dizel", transmission: "Otomatik" },
    { plate: "07 KMR 456", brand: "Seat", model: "Leon 1.5 eTSI", year: 2022, status: "Musait", customer: "Burak Özkan", phone: "0531 666 99 00", vin: "VSSZZZKLZNR091823", mileage: "33.000 km", fuel_type: "Hibrit", transmission: "Otomatik" },
    { plate: "34 GAR 567", brand: "Audi", model: "Q3 35 TFSI", year: 2021, status: "Bakimda", customer: "Dilek Akın", phone: "0537 777 00 11", vin: "WAUZZZF37M1091823", mileage: "47.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 BEY 678", brand: "Ford", model: "Puma 1.0 EcoBoost", year: 2023, status: "Musait", customer: "Turgay Erdem", phone: "0536 888 11 22", vin: "WF0KXXTTKKP091823", mileage: "12.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "35 BOR 789", brand: "Peugeot", model: "208 1.2 PureTech", year: 2022, status: "Bakimda", customer: "Burak Özkan", phone: "0531 666 99 00", vin: "VF3UPHNKUML091823", mileage: "29.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "41 GEB 890", brand: "Volkswagen", model: "Tiguan 1.5 TSI", year: 2022, status: "Musait", customer: "Halil İbrahim Kurt", phone: "0533 000 33 44", vin: "WVGZZZ5NZNP091823", mileage: "48.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "34 USTA 99", brand: "Honda", model: "CR-V 1.5 VTEC", year: 2020, status: "Agir Hasarli", customer: "Zafer Ertekin", phone: "0542 111 44 55", vin: "SHHRE6850LU091823", mileage: "98.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 TAM 01", brand: "Opel", model: "Astra 1.2 Turbo", year: 2023, status: "Musait", customer: "Sevgi Balkan", phone: "0539 222 55 66", vin: "W0VBD6HP4PY091823", mileage: "16.000 km", fuel_type: "Benzin", transmission: "Otomatik" }
  ];

  const insertVehStmt = db.prepare(`
    INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDmgStmt = db.prepare(`
    INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, repaired_date, cost_estimate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSrvStmt = db.prepare(`
    INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  seedVehicles.forEach((v, index) => {
    insertVehStmt.run(v.plate, v.brand, v.model, v.year, v.status, v.customer, v.phone, v.vin, v.mileage, v.fuel_type, v.transmission, '2026-09-30');
    const vehId = index + 1;

    // Add initial damages & services based on vehicle status
    if (v.status === 'Agir Hasarli') {
      insertDmgStmt.run(vehId, 'Ön Panel, Şasi ve Karoser', 'Ağır çarpışma sonucu şasi ucu ve travers hasarlı, airbag kontrolü gerekiyor.', 'Ağır', 'Aktif', '30 Eylül 2026', null, '95.000 ₺');
      insertSrvStmt.run(vehId, '30 Eylül 2026', 'Ağır Hasar Kabulü & Ekspertiz', '95.000 ₺', 'Devam Ediyor', 'Robotlu şasi düzeltme tezgahına alındı.', 'Usta Serdar');
    } else if (v.status === 'Bakimda') {
      insertDmgStmt.run(vehId, 'Mekanik & Aşınma Arızası', 'Periyodik kontroller sırasında sürtme veya mekanik aşınma tespit edildi.', 'Orta', 'Aktif', '30 Eylül 2026', null, '7.500 ₺');
      insertSrvStmt.run(vehId, '30 Eylül 2026', 'Mekanik Onarım & Servis', '7.500 ₺', 'Devam Ediyor', 'Parça değişimi ve test çalışmaları yapılıyor.', 'Usta Mehmet');
    } else {
      insertDmgStmt.run(vehId, 'Tampon / Çamurluk', 'Hafif sürtme hasarı vardı, boyasız göçük düzeltme ile giderildi.', 'Hafif', 'Onarıldı', '25 Eylül 2026', '30 Eylül 2026', '3.500 ₺');
      insertSrvStmt.run(vehId, '30 Eylül 2026', 'Periyodik Bakım & Teslim Kontrolü', '3.500 ₺', 'Tamamlandı', 'Araç tüm testlerden başarıyla geçti, müşteriye teslime hazırlandı.', 'Usta Can');
    }
  });

  console.log('✅ 34 araç, hasar kayıtları ve servis geçmişleri SQLite veritabanına başarıyla kaydedildi!');
}

// ---------------- REST API ROUTES ----------------

// 1. GET ALL VEHICLES WITH DAMAGES & SERVICES
app.get('/api/vehicles', (req, res) => {
  try {
    const vehicles = db.prepare('SELECT * FROM vehicles ORDER BY id DESC').all();
    const damages = db.prepare('SELECT * FROM damages').all();
    const services = db.prepare('SELECT * FROM services ORDER BY id DESC').all();

    const result = vehicles.map(v => ({
      ...v,
      damages: damages.filter(d => d.vehicle_id === v.id),
      services: services.filter(s => s.vehicle_id === v.id)
    }));

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. GET SINGLE VEHICLE
app.get('/api/vehicles/:id', (req, res) => {
  try {
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    const damages = db.prepare('SELECT * FROM damages WHERE vehicle_id = ?').all(req.params.id);
    const services = db.prepare('SELECT * FROM services WHERE vehicle_id = ? ORDER BY id DESC').all(req.params.id);

    res.json({ ...vehicle, damages, services });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. CREATE NEW VEHICLE
app.post('/api/vehicles', (req, res) => {
  try {
    const { plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, damage_part, damage_desc, damage_severity } = req.body;

    const stmt = db.prepare(`
      INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const dateStr = new Date().toISOString().split('T')[0];
    const result = stmt.run(
      plate.toUpperCase().trim(),
      brand.trim(),
      model.trim() || 'Standart',
      Number(year) || 2022,
      status || 'Bakimda',
      customer.trim(),
      phone.trim() || '0500 000 00 00',
      vin ? vin.toUpperCase().trim() : `VIN-${Date.now()}`,
      mileage ? `${mileage} km` : 'Belirtilmedi',
      fuel_type || 'Benzin',
      transmission || 'Otomatik',
      dateStr
    );

    const newVehicleId = result.lastInsertRowid;

    // Optional damage
    if (damage_part) {
      db.prepare(`
        INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(newVehicleId, damage_part, damage_desc || 'Girişte tespit edilen hasar', damage_severity || 'Orta', 'Aktif', 'Bugün', 'Ekspertiz Bekleniyor');
    }

    // Default service record
    const initialServiceStatus = (status === 'Musait') ? 'Tamamlandı' : 'Devam Ediyor';
    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(newVehicleId, 'Bugün', 'Araç Servis Kabulü', 'Kabul Yapıldı', initialServiceStatus, initialServiceStatus === 'Tamamlandı' ? 'Araç teslimata hazır şekilde kabul edildi.' : 'Araç atölyeye kabul edildi, servis ve bakım işlemleri devam ediyor.', 'Servis Danışmanı');

    res.status(201).json({ success: true, id: newVehicleId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. UPDATE VEHICLE STATUS (WITH AUTOMATIC DAMAGE REPAIR LOGIC!)
app.put('/api/vehicles/:id/status', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const { newStatus } = req.body;

    if (!['Musait', 'Bakimda', 'Agir Hasarli'].includes(newStatus)) {
      return res.status(400).json({ error: 'Geçersiz durum' });
    }

    // KULLANICI KURALI: Eğer araç Müsait yapılmak isteniyorsa ve devam eden bakım varsa ENGELLE!
    if (newStatus === 'Musait') {
      const ongoingServices = db.prepare("SELECT * FROM services WHERE vehicle_id = ? AND status != 'Tamamlandı'").all(vehicleId);
      if (ongoingServices.length > 0) {
        return res.status(400).json({ 
          success: false, 
          error: 'Bu aracın atölyede devam eden bakımı bulunmaktadır! Devam eden bakım tamamlanmadan araç Müsait durumuna alınamaz.',
          ongoingServices 
        });
      }
    }

    // Update vehicle status in SQLite
    db.prepare('UPDATE vehicles SET status = ? WHERE id = ?').run(newStatus, vehicleId);

    let autoRepairedCount = 0;

    // Eğer Müsait yapıldıysa (tüm bakımlar bittiğinde), hasarları onar ve teslimat kaydı oluştur
    if (newStatus === 'Musait') {
      const todayStr = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

      // 1. Update all active damages to 'Onarıldı'
      const activeDamages = db.prepare("SELECT * FROM damages WHERE vehicle_id = ? AND status = 'Aktif'").all(vehicleId);
      if (activeDamages.length > 0) {
        autoRepairedCount = activeDamages.length;
        db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE vehicle_id = ? AND status = 'Aktif'").run(todayStr, vehicleId);

        const damagedParts = activeDamages.map(d => d.part).join(', ');
        db.prepare(`
          INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          vehicleId,
          todayStr,
          'Hasar Onarımı ve Teslim Öncesi Kontrol',
          'Tamamlandı',
          'Tamamlandı',
          `Araç durumu "Müsait" (Teslime Hazır) yapıldı. Aktif hasarlar (${damagedParts}) onarıldı, son kontroller tamamlandı.`,
          'Atölye Şefi'
        );
      }
    }

    res.json({ success: true, newStatus, autoRepairedCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. ADD DAMAGE RECORD
app.post('/api/damages', (req, res) => {
  try {
    const { vehicle_id, part, description, severity, cost_estimate } = req.body;
    const todayStr = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

    db.prepare(`
      INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, part, description, severity || 'Orta', 'Aktif', todayStr, cost_estimate ? `${cost_estimate} ₺` : 'Belirtilmedi');

    // If vehicle was Müsait, put back in maintenance
    db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status = 'Musait'").run(vehicle_id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. MANUALLY REPAIR DAMAGE
app.put('/api/damages/:id/repair', (req, res) => {
  try {
    const todayStr = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE id = ?").run(todayStr, req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. ADD SERVICE RECORD
app.post('/api/services', (req, res) => {
  try {
    const { vehicle_id, type, cost, details, technician, status } = req.body;
    const todayStr = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    const serviceStatus = status || 'Devam Ediyor';

    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, todayStr, type, cost ? `${cost} ₺` : 'Belirtilmedi', serviceStatus, details || 'Servis ve bakım işlemi atölyede devam ediyor.', technician || 'Servis');

    // Eğer servis Devam Ediyor olarak açıldıysa araç durumunu Bakımda yap
    if (serviceStatus === 'Devam Ediyor') {
      db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status = 'Musait'").run(vehicle_id);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7b. COMPLETE ONGOING SERVICE (Bakımı Tamamla & Teslime Hazırla)
app.put('/api/services/:id/complete', (req, res) => {
  try {
    const todayStr = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    db.prepare(`
      UPDATE services 
      SET status = 'Tamamlandı', 
          details = 'Periyodik bakım ve parça kontrolleri başarıyla tamamlandı. Araç teslimata hazır.',
          date = ?
      WHERE id = ?
    `).run(todayStr, req.params.id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7c. GET ALL SERVICES (Geçmiş Araba Tamirleri & Servis Sayfası İçin)
app.get('/api/services', (req, res) => {
  try {
    const allServices = db.prepare(`
      SELECT services.*, vehicles.plate, vehicles.brand, vehicles.model, vehicles.customer, vehicles.phone
      FROM services
      JOIN vehicles ON services.vehicle_id = vehicles.id
      ORDER BY services.id DESC
    `).all();

    res.json(allServices);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 8. DELETE VEHICLE
app.delete('/api/vehicles/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM damages WHERE vehicle_id = ?').run(req.params.id);
    db.prepare('DELETE FROM services WHERE vehicle_id = ?').run(req.params.id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start Express Server
app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🚀 TüZen Oto Servis (HTML/CSS + Saf JS + SQLite) Yayında!`);
  console.log(`🌐 Adres: http://localhost:${PORT}`);
  console.log(`💾 Veritabanı: ${path.join(__dirname, 'garage.db')} (Gerçek SQLite)`);
  console.log(`=======================================================`);
});
