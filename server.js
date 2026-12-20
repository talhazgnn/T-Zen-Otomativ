const express = require('express');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = 3001;

// Middleware for JSON and static files
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Initialize SQLite database
const db = new DatabaseSync(path.join(__dirname, 'garage.db'));

// Helpers for ISO dates & currency normalization
function toIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function offsetIsoDate(daysOffset) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return toIsoDate(d);
}

function normalizeMoney(raw) {
  if (raw === null || raw === undefined) return '';
  const text = String(raw).trim();
  if (!text) return '';
  const cleaned = text.replace(/₺/g, '').replace(/\s+/g, '').trim();
  if (!/^\d[\d.,]*$/.test(cleaned)) return '';
  const digitsOnly = cleaned.replace(/[.,]/g, '');
  const num = Number(digitsOnly);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `${num.toLocaleString('tr-TR')} ₺`;
}

// Diversified realistic workshop job templates
const HEAVY_JOBS = [
  { type: 'Şasi düzeltme ve ön panel değişimi', cost: '95.000 ₺', details: 'Şasi ucu robot tezgahında düzeltiliyor, ön panel ve travers yenileniyor.', tech: 'Usta Serdar', part: 'Ön panel ve şasi ucu', desc: 'Ön çarpışma sonucu şasi ucu ve travers hasarlı, airbag kontrolü yapılıyor.' },
  { type: 'Sol yan kaporta onarımı ve boya', cost: '48.500 ₺', details: 'Sol ön ve arka kapı sacı düzeltme, çamurluk değişimi ve fırın boya işlemi.', tech: 'Usta Hakan', part: 'Sol kapılar ve çamurluk', desc: 'Yan darbe nedeniyle iki kapı sacı ve orta direk hasarlı.' },
  { type: 'Ön çarpışma onarımı ve airbag kontrolü', cost: '82.000 ₺', details: 'Ön kaput, far grubu ve emniyet kemeri gergileri yenileniyor.', tech: 'Usta Serdar', part: 'Kaput, tampon ve far grubu', desc: 'Çarpışma kaynaklı ön mekanik hasar ve sensör değişimi gerekiyor.' },
  { type: 'Arka çamurluk ve bagaj kapağı değişimi', cost: '54.000 ₺', details: 'Arka panel düzeltme, bagaj kapağı değişimi ve renk uyumu boyası.', tech: 'Usta Hakan', part: 'Arka çamurluk ve bagaj', desc: 'Arkadan çarpma nedeniyle bagaj havuzu ve arka panel eğikliği mevcut.' },
  { type: 'Radyatör, tampon ve far grubu yenileme', cost: '63.500 ₺', details: 'Su radyatörü, klima kondanseri ve ön tampon bağlantı ayakları değişiyor.', tech: 'Usta Serdar', part: 'Ön panel ve soğutma grubu', desc: 'Ön darbe sonucu soğutma radyatörü delinmiş ve ön tampon kırık.' },
  { type: 'Sağ ön şasi ucu ve süspansiyon onarımı', cost: '68.000 ₺', details: 'Sağ podye düzeltme, salıncak ve aks değişimi ardından rot ayarı yapılacak.', tech: 'Usta Kemal', part: 'Sağ ön şasi ve yürüyen aksam', desc: 'Kaldırım darbesi sonrası sağ ön teker taşıyıcı ve şasi ucu hasarlı.' },
  { type: 'Tavan ve ön direk kaporta düzeltme', cost: '74.000 ₺', details: 'Ön cam sökülerek direk düzeltme, macunsuz onarım ve boya uygulanıyor.', tech: 'Usta Hakan', part: 'Ön direk ve tavan kenarı', desc: 'Dolu ve darbe kaynaklı tavan kenarı ve A sütunu hasarı mevcut.' }
];

const MAINT_JOBS = [
  { type: '60.000 km ağır bakım ve triger seti', cost: '14.500 ₺', details: 'Triger kayışı, devirdaim pompası, bujiler ve tüm filtreler yenileniyor.', tech: 'Usta Mehmet', part: 'Triger ve kayış grubu', desc: 'Ağır bakım periyodu geldiği için triger seti değişimi yapılıyor.' },
  { type: 'Fren balata ve disk değişimi', cost: '6.800 ₺', details: 'Ön ve arka fren diskleri ile balatalar değişiyor, fren hidroliği yenileniyor.', tech: 'Usta Ali', part: 'Ön ve arka fren sistemi', desc: 'Fren disklerinde aşınma ve titreşim tespit edildi.' },
  { type: 'DSG kavrama ve şanzıman yağı bakımı', cost: '24.000 ₺', details: 'Kavrama seti değişimi, mekatronik kontrolü ve şanzıman yağı yenileme.', tech: 'Usta Mehmet', part: 'Otomatik şanzıman kavraması', desc: 'Vites geçişlerinde titreme ve kavrama aşınması mevcut.' },
  { type: 'Turbo hortumu ve enjektör temizliği', cost: '11.200 ₺', details: 'Basınç kaçağı yapan turbo hortumu yenileniyor, 4 enjektör test ediliyor.', tech: 'Usta Kemal', part: 'Turbo basınç hattı', desc: 'Çekiş düşüklüğü ve turbo basınç kaçağı tespit edildi.' },
  { type: 'Ön takım, salıncak ve rot balans', cost: '8.500 ₺', details: 'Ön salıncak burçları, rot başları ve Z-rotlar yenilenip rot ayarı yapılacak.', tech: 'Usta Ali', part: 'Ön yürüyen aksam', desc: 'Bozuk zeminde ön takımdan gelen ses nedeniyle burç değişimi gerekli.' },
  { type: '15.000 km periyodik yağ ve filtre bakımı', cost: '4.500 ₺', details: '5W-30 tam sentetik motor yağı, yağ, hava ve polen filtresi değişimi.', tech: 'Usta Can', part: 'Periyodik bakım kalemleri', desc: 'Yıllık periyodik bakım ve sıvı seviye kontrolleri.' },
  { type: 'Klima kompresörü değişimi ve gaz dolumu', cost: '13.800 ₺', details: 'Arızalı klima kompresörü değişiyor, sistem vakumlanıp gaz dolumu yapılacak.', tech: 'Usta Mehmet', part: 'Klima kompresörü', desc: 'Klima soğutmuyor, kompresör kavramasında arıza tespit edildi.' },
  { type: 'Baskı balata ve volan değişimi', cost: '19.500 ₺', details: 'Debriyaj seti, bilya ve çift kütleli volan yenileniyor.', tech: 'Usta Kemal', part: 'Debriyaj ve volan grubu', desc: 'Debriyaj kaçırması ve rölantide volan sesi mevcut.' },
  { type: 'Partikül filtresi (DPF) temizliği', cost: '7.200 ₺', details: 'DPF sökülerek kimyasal temizlik yapılıyor, basınç sensörü kalibre ediliyor.', tech: 'Usta Ali', part: 'Egzoz partikül filtresi', desc: 'DPF tıkanıklığı nedeniyle motor arıza lambası yanıyor.' },
  { type: 'Amortisör ve helezon yayı değişimi', cost: '9.400 ₺', details: 'Ön amortisör takımı, üst takozlar ve helezon yayları yenileniyor.', tech: 'Usta Can', part: 'Ön süspansiyon sistemi', desc: 'Sol ön amortisörde yağ kaçağı tespit edildi.' },
  { type: 'Şarj dinamosu ve akü değişimi', cost: '6.200 ₺', details: 'Alternatör konjektörü onarılıyor ve yeni AGM akü montajı yapılıyor.', tech: 'Usta Mehmet', part: 'Şarj ve elektrik sistemi', desc: 'Şarj voltajı düşük, sabahları geç çalışma şikayeti var.' },
  { type: 'Direksiyon kutusu revizyonu', cost: '12.600 ₺', details: 'Elektrikli direksiyon kutusu burç ve tork sensörü revizyonu yapılıyor.', tech: 'Usta Kemal', part: 'Direksiyon kutusu', desc: 'Direksiyon çevirirken boşluk ve tıkırtı sesi tespit edildi.' },
  { type: 'Devirdaim ve termostat değişimi', cost: '7.800 ₺', details: 'Su kaçağı yapan devirdaim pompası ve termostat yenilenip antifriz basılıyor.', tech: 'Usta Ali', part: 'Soğutma sistemi', desc: 'Motor soğutma suyu eksiltme şikayeti üzerine sızıntı tespit edildi.' }
];

const READY_JOBS = [
  { type: 'Periyodik bakım ve teslim kontrolü', cost: '4.200 ₺', details: 'Yağ ve filtre bakımı tamamlandı, tüm testlerden geçti.', tech: 'Usta Can', part: 'Periyodik bakım', desc: 'Rutin bakım ve yol testi tamamlandı.' },
  { type: 'Boyasız göçük düzeltme (PDR)', cost: '3.500 ₺', details: 'Sağ kapıdaki park göçüğü boyasız olarak giderildi.', tech: 'Usta Hakan', part: 'Sağ ön kapı', desc: 'Hafif otopark göçüğü giderildi.' },
  { type: 'Ön tampon lokal boya ve pasta cila', cost: '5.400 ₺', details: 'Tampon köşesi lokal boyandı, yüzey parlatma tamamlandı.', tech: 'Usta Hakan', part: 'Ön tampon köşesi', desc: 'Sürtme izi lokal boya ile onarıldı.' },
  { type: 'Kışlık bakım ve antifriz değişimi', cost: '3.200 ₺', details: 'Antifriz derecesi ayarlandı, silecek ve akü testleri yapıldı.', tech: 'Usta Can', part: 'Soğutma ve akü kontrolü', desc: 'Mevsimlik bakım tamamlandı.' },
  { type: 'Fren hidroliği ve balata değişimi', cost: '4.800 ₺', details: 'Ön balatalar yenilendi, fren test cihazında kontrol edildi.', tech: 'Usta Ali', part: 'Ön fren balataları', desc: 'Aşınan balatalar yenilendi.' },
  { type: 'Klima bakımı ve polen filtresi', cost: '2.600 ₺', details: 'Klima gazı tamamlandı, aktif karbonlu polen filtresi takıldı.', tech: 'Usta Can', part: 'Klima kanalı ve filtre', desc: 'Klima performans bakımı tamamlandı.' },
  { type: '4 teker rot balans ve lastik kontrolü', cost: '2.900 ₺', details: 'Dört teker balans ve ön düzen geometrisi ayarlandı.', tech: 'Usta Ali', part: 'Ön düzen ayarı', desc: 'Direksiyon çekme sorunu giderildi.' },
  { type: '100.000 km genel revizyon', cost: '18.000 ₺', details: 'Tüm sıvılar, V-kayışı ve şanzıman filtresi yenilendi.', tech: 'Usta Mehmet', part: '100.000 km bakım grubu', desc: 'Genel revizyon ve test sürüşü tamamlandı.' },
  { type: 'Far ayarı ve elektrik tesisat kontrolü', cost: '2.400 ₺', details: 'LED far yükseklik sensörü kalibre edildi, arıza kodları silindi.', tech: 'Usta Mehmet', part: 'Aydınlatma sistemi', desc: 'Far seviye uyarısı giderildi.' },
  { type: 'Kapı sacı rötuş ve boya koruma', cost: '4.900 ₺', details: 'Çizik giderme ve seramik destekli boya koruma uygulandı.', tech: 'Usta Hakan', part: 'Sol arka kapı', desc: 'Yüzeysel çizik giderildi.' },
  { type: 'Motor yağı ve buji değişimi', cost: '5.100 ₺', details: 'İridyum buji seti ve motor yağı değişimi tamamlandı.', tech: 'Usta Can', part: 'Ateşleme ve yağlama', desc: 'Periyodik ateşleme bakımı tamamlandı.' },
  { type: 'Ekspertiz ve yol testi kontrolü', cost: '3.000 ₺', details: 'Mekanik, elektronik ve alt takım kontrolleri eksiksiz tamamlandı.', tech: 'Usta Kemal', part: 'Genel kontrol', desc: 'Teslim öncesi ekspertiz tamamlandı.' }
];

// Schedule pools distributed across last 1-20 days, with several overdue active items
const HEAVY_SCHEDULES = [
  { intake: -19, delivery: -4 },
  { intake: -16, delivery: -2 },
  { intake: -13, delivery: -1 },
  { intake: -10, delivery: 0 },
  { intake: -8, delivery: 2 },
  { intake: -5, delivery: 5 },
  { intake: -3, delivery: 7 }
];

const MAINT_SCHEDULES = [
  { intake: -15, delivery: -3 },
  { intake: -12, delivery: -2 },
  { intake: -9, delivery: -1 },
  { intake: -7, delivery: 0 },
  { intake: -6, delivery: 0 },
  { intake: -5, delivery: 1 },
  { intake: -4, delivery: 1 },
  { intake: -4, delivery: 2 },
  { intake: -3, delivery: 2 },
  { intake: -3, delivery: 3 },
  { intake: -2, delivery: 4 },
  { intake: -2, delivery: 5 },
  { intake: -1, delivery: 3 }
];

const READY_SCHEDULES = [
  { intake: -18, delivery: -2 },
  { intake: -14, delivery: -1 },
  { intake: -11, delivery: -1 },
  { intake: -9, delivery: 0 },
  { intake: -8, delivery: 0 },
  { intake: -6, delivery: 0 },
  { intake: -5, delivery: -1 },
  { intake: -4, delivery: 0 },
  { intake: -3, delivery: 0 },
  { intake: -2, delivery: 0 },
  { intake: -1, delivery: 0 },
  { intake: -7, delivery: -2 }
];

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
    created_at TEXT NOT NULL,
    intake_date TEXT,
    delivery_date TEXT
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

// Schema migration: ensure intake_date and delivery_date exist
const vehicleCols = db.prepare('PRAGMA table_info(vehicles)').all().map(c => c.name);
if (!vehicleCols.includes('intake_date')) {
  db.exec('ALTER TABLE vehicles ADD COLUMN intake_date TEXT');
}
if (!vehicleCols.includes('delivery_date')) {
  db.exec('ALTER TABLE vehicles ADD COLUMN delivery_date TEXT');
}

// Seed 34 realistic vehicles if database is empty
const vehicleCount = db.prepare('SELECT COUNT(*) as count FROM vehicles').get().count;

if (vehicleCount === 0) {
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
    { plate: "34 BZK 111", brand: "Dacia", model: "Duster 1.3 TCe 4x4", year: 2021, status: "Agir Hasarli", customer: "Erdem Korkmaz", phone: "0537 333 44 55", vin: "VF1HSD00867891234", mileage: "72.000 km", fuel_type: "Benzin", transmission: "Manuel" },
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
    { plate: "34 UST 99", brand: "Honda", model: "CR-V 1.5 VTEC", year: 2020, status: "Agir Hasarli", customer: "Zafer Ertekin", phone: "0542 111 44 55", vin: "SHHRE6850LU091823", mileage: "98.000 km", fuel_type: "Benzin", transmission: "Otomatik" },
    { plate: "06 TAM 01", brand: "Opel", model: "Astra 1.2 Turbo", year: 2023, status: "Musait", customer: "Sevgi Balkan", phone: "0539 222 55 66", vin: "W0VBD6HP4PY091823", mileage: "16.000 km", fuel_type: "Benzin", transmission: "Otomatik" }
  ];

  const insertVehStmt = db.prepare(`
    INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at, intake_date, delivery_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDmgStmt = db.prepare(`
    INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, repaired_date, cost_estimate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSrvStmt = db.prepare(`
    INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let hIdx = 0, mIdx = 0, rIdx = 0;

  seedVehicles.forEach((v, index) => {
    let sched, job, dmgSeverity, dmgStatus, srvStatus;
    if (v.status === 'Agir Hasarli') {
      sched = HEAVY_SCHEDULES[hIdx % HEAVY_SCHEDULES.length];
      job = HEAVY_JOBS[hIdx % HEAVY_JOBS.length];
      dmgSeverity = 'Ağır';
      dmgStatus = 'Aktif';
      srvStatus = 'Devam Ediyor';
      hIdx++;
    } else if (v.status === 'Bakimda') {
      sched = MAINT_SCHEDULES[mIdx % MAINT_SCHEDULES.length];
      job = MAINT_JOBS[mIdx % MAINT_JOBS.length];
      dmgSeverity = 'Orta';
      dmgStatus = 'Aktif';
      srvStatus = 'Devam Ediyor';
      mIdx++;
    } else {
      sched = READY_SCHEDULES[rIdx % READY_SCHEDULES.length];
      job = READY_JOBS[rIdx % READY_JOBS.length];
      dmgSeverity = 'Hafif';
      dmgStatus = 'Onarıldı';
      srvStatus = 'Tamamlandı';
      rIdx++;
    }

    const intakeIso = offsetIsoDate(sched.intake);
    const deliveryIso = offsetIsoDate(sched.delivery);
    const srvDate = v.status === 'Musait' ? deliveryIso : intakeIso;

    insertVehStmt.run(
      v.plate, v.brand, v.model, v.year, v.status, v.customer, v.phone,
      v.vin, v.mileage, v.fuel_type, v.transmission, intakeIso, intakeIso, deliveryIso
    );
    const vehId = index + 1;

    insertDmgStmt.run(
      vehId, job.part, job.desc, dmgSeverity, dmgStatus, intakeIso,
      dmgStatus === 'Onarıldı' ? deliveryIso : null, job.cost
    );
    insertSrvStmt.run(vehId, srvDate, job.type, job.cost, srvStatus, job.details, job.tech);
  });
}

// ---------------- REST API ROUTES ----------------

// Tüm araçları ilişkili hasar ve servis kayıtlarıyla birlikte döndürür
app.get('/api/vehicles', (req, res) => {
  try {
    const vehicles = db.prepare('SELECT * FROM vehicles ORDER BY id DESC').all();
    const damages = db.prepare('SELECT * FROM damages ORDER BY id DESC').all();
    const services = db.prepare('SELECT * FROM services ORDER BY date DESC, id DESC').all();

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

// Yeni araç kabulü oluşturur
app.post('/api/vehicles', (req, res) => {
  try {
    const {
      plate, brand, model, year, status, customer, phone, vin,
      mileage, fuel_type, transmission,
      intake_date, delivery_date,
      damage_part, damage_desc, damage_severity
    } = req.body;

    const todayIso = toIsoDate(new Date());
    const finalIntake = (intake_date && /^\d{4}-\d{2}-\d{2}$/.test(intake_date)) ? intake_date : todayIso;
    const defaultDeliveryOffset = status === 'Musait' ? 0 : status === 'Agir Hasarli' ? 5 : 2;
    const finalDelivery = (delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(delivery_date))
      ? delivery_date
      : offsetIsoDate(defaultDeliveryOffset);

    const stmt = db.prepare(`
      INSERT INTO vehicles (plate, brand, model, year, status, customer, phone, vin, mileage, fuel_type, transmission, created_at, intake_date, delivery_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const cleanMileage = mileage
      ? (String(mileage).toLowerCase().includes('km') ? String(mileage).trim() : `${String(mileage).trim()} km`)
      : 'Belirtilmedi';

    const result = stmt.run(
      plate.toUpperCase().trim(),
      brand.trim(),
      (model || '').trim() || 'Standart',
      Number(year) || 2022,
      status || 'Bakimda',
      customer.trim(),
      (phone || '').trim() || '0500 000 00 00',
      vin ? vin.toUpperCase().trim() : `VIN-${Date.now()}`,
      cleanMileage,
      fuel_type || 'Benzin',
      transmission || 'Otomatik',
      finalIntake,
      finalIntake,
      finalDelivery
    );

    const newVehicleId = result.lastInsertRowid;

    if (damage_part) {
      db.prepare(`
        INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(newVehicleId, damage_part, damage_desc || 'Girişte tespit edilen hasar', damage_severity || 'Orta', 'Aktif', finalIntake, '');
    }

    const initialServiceStatus = (status === 'Musait') ? 'Tamamlandı' : 'Devam Ediyor';
    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      newVehicleId,
      finalIntake,
      'Araç servis kabulü',
      '',
      initialServiceStatus,
      initialServiceStatus === 'Tamamlandı' ? 'Araç teslimata hazır şekilde kabul edildi.' : 'Araç atölyeye kabul edildi, servis ve bakım işlemleri devam ediyor.',
      'Servis Danışmanı'
    );

    res.status(201).json({ success: true, id: newVehicleId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3b. UPDATE VEHICLE INTAKE / DELIVERY DATES
app.put('/api/vehicles/:id/dates', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const { intake_date, delivery_date } = req.body;

    const vehicle = db.prepare('SELECT id, intake_date, delivery_date FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    const nextIntake = (intake_date && /^\d{4}-\d{2}-\d{2}$/.test(intake_date)) ? intake_date : vehicle.intake_date;
    const nextDelivery = (delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(delivery_date)) ? delivery_date : vehicle.delivery_date;

    db.prepare('UPDATE vehicles SET intake_date = ?, delivery_date = ? WHERE id = ?').run(nextIntake, nextDelivery, vehicleId);
    res.json({ success: true, intake_date: nextIntake, delivery_date: nextDelivery });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. UPDATE VEHICLE STATUS (WITH AUTOMATIC DAMAGE REPAIR LOGIC!)
app.put('/api/vehicles/:id/status', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const { newStatus } = req.body;

    if (!['Musait', 'Bakimda', 'Agir Hasarli', 'Teslim Edildi'].includes(newStatus)) {
      return res.status(400).json({ error: 'Geçersiz durum' });
    }

    if (newStatus === 'Musait' || newStatus === 'Teslim Edildi') {
      const ongoingServices = db.prepare("SELECT * FROM services WHERE vehicle_id = ? AND status != 'Tamamlandı'").all(vehicleId);
      if (ongoingServices.length > 0) {
        return res.status(400).json({
          success: false,
          error: 'Bu aracın atölyede devam eden bakımı bulunmaktadır. Devam eden bakım tamamlanmadan bu işlem yapılamaz.',
          ongoingServices
        });
      }
    }

    db.prepare('UPDATE vehicles SET status = ? WHERE id = ?').run(newStatus, vehicleId);

    let autoRepairedCount = 0;
    const todayIso = toIsoDate(new Date());

    if (newStatus === 'Musait') {
      const activeDamages = db.prepare("SELECT * FROM damages WHERE vehicle_id = ? AND status = 'Aktif'").all(vehicleId);
      if (activeDamages.length > 0) {
        autoRepairedCount = activeDamages.length;
        db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE vehicle_id = ? AND status = 'Aktif'").run(todayIso, vehicleId);

        const damagedParts = activeDamages.map(d => d.part).join(', ');
        db.prepare(`
          INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          vehicleId,
          todayIso,
          'Hasar onarımı ve teslim öncesi kontrol',
          '',
          'Tamamlandı',
          `Araç teslime hazır durumuna alındı. Aktif hasarlar (${damagedParts}) onarıldı, son kontroller tamamlandı.`,
          'Atölye Şefi'
        );
      }
    }

    res.json({ success: true, newStatus, autoRepairedCount });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4b. DELIVER VEHICLE (Teslim et -> Atölyeden çıkar, Servis geçmişine kaydet, kaydı silme)
app.post('/api/vehicles/:id/deliver', (req, res) => {
  try {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Araç bulunamadı' });

    if (vehicle.status !== 'Musait') {
      return res.status(400).json({ error: 'Yalnızca teslime hazır durumdaki araçlar teslim edilebilir.' });
    }

    const ongoingServices = db.prepare("SELECT * FROM services WHERE vehicle_id = ? AND status != 'Tamamlandı'").all(vehicleId);
    if (ongoingServices.length > 0) {
      return res.status(400).json({
        error: 'Devam eden servis işlemi bulunan araç teslim edilemez.',
        ongoingServices
      });
    }

    const todayIso = toIsoDate(new Date());

    // Güvenlik ağı: aktif hasar varsa onarıldı olarak kapat
    db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE vehicle_id = ? AND status = 'Aktif'").run(todayIso, vehicleId);

    // Aracı silmeden 'Teslim Edildi' statüsüne al ve teslim tarihini kaydet
    db.prepare("UPDATE vehicles SET status = 'Teslim Edildi', delivery_date = ? WHERE id = ?").run(todayIso, vehicleId);

    // Servis geçmişine teslim kaydını ekle
    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      vehicleId,
      todayIso,
      'Araç teslimi',
      '',
      'Tamamlandı',
      `${vehicle.customer} adına teslim edildi.`,
      'Servis Yetkilisi'
    );

    res.json({ success: true, delivered_date: todayIso });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. ADD DAMAGE RECORD
app.post('/api/damages', (req, res) => {
  try {
    const { vehicle_id, part, description, severity, cost_estimate } = req.body;
    const todayIso = toIsoDate(new Date());

    db.prepare(`
      INSERT INTO damages (vehicle_id, part, description, severity, status, reported_date, cost_estimate)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, part, description || '', severity || 'Orta', 'Aktif', todayIso, normalizeMoney(cost_estimate));

    db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status IN ('Musait', 'Teslim Edildi')").run(vehicle_id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. MANUALLY REPAIR DAMAGE
app.put('/api/damages/:id/repair', (req, res) => {
  try {
    const todayIso = toIsoDate(new Date());
    db.prepare("UPDATE damages SET status = 'Onarıldı', repaired_date = ? WHERE id = ?").run(todayIso, req.params.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. ADD SERVICE RECORD
app.post('/api/services', (req, res) => {
  try {
    const { vehicle_id, type, cost, details, technician, status } = req.body;
    const todayIso = toIsoDate(new Date());
    const serviceStatus = status || 'Devam Ediyor';

    db.prepare(`
      INSERT INTO services (vehicle_id, date, type, cost, status, details, technician)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vehicle_id, todayIso, type, normalizeMoney(cost), serviceStatus, details || 'Servis ve bakım işlemi atölyede devam ediyor.', technician || 'Servis');

    if (serviceStatus === 'Devam Ediyor') {
      db.prepare("UPDATE vehicles SET status = 'Bakimda' WHERE id = ? AND status IN ('Musait', 'Teslim Edildi')").run(vehicle_id);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7b. COMPLETE ONGOING SERVICE
app.put('/api/services/:id/complete', (req, res) => {
  try {
    const todayIso = toIsoDate(new Date());
    db.prepare(`
      UPDATE services
      SET status = 'Tamamlandı',
          details = 'Periyodik bakım ve parça kontrolleri tamamlandı. Araç teslimata hazır.',
          date = ?
      WHERE id = ?
    `).run(todayIso, req.params.id);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Araç kaydını ilişkili hasar ve servis kayıtlarıyla birlikte siler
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
  console.log(`Tüzen Otomotiv yayında: http://localhost:${PORT}`);
});
