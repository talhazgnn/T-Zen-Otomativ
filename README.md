# Tüzen Otomotiv — Oto Servis ve Ekspertiz Yönetim Sistemi

Tüzen Otomotiv atölye operasyonları için geliştirilmiş; araç kabul, hasar takibi, periyodik bakım, teslimat ve iş emri yazdırma süreçlerini tek bir arayüzde yöneten iç operasyon web uygulaması.

Uygulama, harici frontend kütüphanesi veya derleme aracı gerektirmeden Node.js dahili SQLite modülü (`node:sqlite`), Express ve saf HTML/CSS/JavaScript ile çalışacak şekilde tasarlanmıştır.

---

## Sistem Mimarisi

İstemci tarafı tek sayfa (SPA) mantığında üç görünüm (`Atölye`, `Müşteriler`, `Servis geçmişi`) ve iki işlem penceresi (`Araç kabulü`, `Araç detayı`) üzerinden çalışır. Tüm veri mutasyonları Express REST API katmanından geçer ve yerel `garage.db` SQLite veritabanına eşzamanlı olarak yazılır.

```mermaid
flowchart LR
    subgraph Client["İstemci Katmanı (public/)"]
        UI["HTML / CSS Arayüzü"]
        JS["Vanilla JS Durum ve Tablo Motoru"]
        PR["@media print İş Emri Çıktısı"]
        UI --- JS
        JS --> PR
    end

    subgraph Server["Uygulama Sunucusu (server.js)"]
        API["Express 4 REST API"]
        RULES["İş Kuralları ve Doğrulama"]
        API --> RULES
    end

    subgraph Storage["Veri Katmanı"]
        SQL["node:sqlite (DatabaseSync)"]
        DB[("garage.db")]
        SQL --- DB
    end

    JS <-->|"JSON / HTTP (Port 3001)"| API
    RULES <-->|"Prepared Statements"| SQL
```

---

## Teknoloji Yığını ve Mimari Kararlar

| Katman | Teknoloji | Gerekçe |
| :--- | :--- | :--- |
| Çalışma Ortamı | Node.js `>= 22.5.0` | Native `node:sqlite` (`DatabaseSync`) desteği; harici C++ derleme (`node-gyp`) gerektirmez. |
| Web Sunucusu | Express `^4.21.2` | Statik dosya sunumu ve REST uç noktaları için tek harici bağımlılık. |
| Veritabanı | SQLite (`garage.db`) | Tek dosyalı, sıfır konfigürasyonlu ilişkisel depolama; atölye ölçeğinde yüksek okuma/yazma hızı. |
| Arayüz | Saf HTML5, CSS3, ES6+ JS | Derleme adımı (bundler/transpiler) ve çerçeve bağımlılığı olmadan doğrudan bakım yapılabilirlik. |
| Belge Çıktısı | Tarayıcı `window.print()` + `@media print` | Harici PDF kütüphanesi olmadan doğrudan A4 iş emri yazdırma ve PDF kaydetme. |

---

## Proje Dizin Yapısı

```text
.
├── server.js          # Express sunucusu, SQLite şema/seed yönetimi ve REST API uç noktaları
├── garage.db          # SQLite veritabanı dosyası (ilk çalıştırmada otomatik oluşturulur)
├── package.json       # Bağımlılıklar ve başlatma betiği
├── .gitignore         # Node.js ve SQLite geçici dosya kuralları
├── README.md          # Teknik dokümantasyon
└── public/
    ├── index.html     # Uygulama iskeleti, görünümler, modallar ve yazdırma kapsayıcısı
    ├── style.css      # Tasarım sistemi, tablo düzeni, duyarlı kurallar ve @media print stilleri
    ├── app.js         # Veri yükleme, filtreleme, sıralama, sayfalama, maliyet hesabı ve iş emri üretimi
    └── logo.png       # Üst menü kurumsal logosu
```

---

## Veritabanı Şeması

Veritabanı `vehicles`, `damages` ve `services` olmak üzere üç ilişkisel tablodan oluşur. Tüm tarih alanları ISO 8601 (`YYYY-MM-DD`) biçiminde, tutar alanları ise Türkçe binlik ayraçlı metin (`8.500 ₺`) biçiminde normalize edilerek saklanır.

```mermaid
erDiagram
    vehicles ||--o{ damages : "vehicle_id (ON DELETE CASCADE)"
    vehicles ||--o{ services : "vehicle_id (ON DELETE CASCADE)"

    vehicles {
        INTEGER id PK
        TEXT plate UK
        TEXT brand
        TEXT model
        INTEGER year
        TEXT status
        TEXT customer
        TEXT phone
        TEXT vin
        TEXT mileage
        TEXT fuel_type
        TEXT transmission
        TEXT created_at
        TEXT intake_date
        TEXT delivery_date
    }

    damages {
        INTEGER id PK
        INTEGER vehicle_id FK
        TEXT part
        TEXT description
        TEXT severity
        TEXT status
        TEXT reported_date
        TEXT repaired_date
        TEXT cost_estimate
    }

    services {
        INTEGER id PK
        INTEGER vehicle_id FK
        TEXT date
        TEXT type
        TEXT cost
        TEXT status
        TEXT details
        TEXT technician
    }
```

### Durum ve Alan Değerleri

| Tablo | Alan | Geçerli Değerler | Arayüz Karşılığı |
| :--- | :--- | :--- | :--- |
| `vehicles` | `status` | `Bakimda`, `Agir Hasarli`, `Musait`, `Teslim Edildi` | Atölyede, Ağır hasarlı, Teslime hazır, Teslim edildi |
| `damages` | `severity` | `Hafif`, `Orta`, `Ağır` | Hafif, Orta, Ağır |
| `damages` | `status` | `Aktif`, `Onarıldı` | Aktif, Onarıldı |
| `services` | `status` | `Devam Ediyor`, `Tamamlandı` | Devam Ediyor, Tamamlandı |

---

## Araç Yaşam Döngüsü ve İş Kuralları

Bir aracın atölyeye kabulünden müşteriye teslimine kadar geçen durum geçişleri sunucu ve istemci tarafında ortak kurallarla korunur.

```mermaid
stateDiagram-v2
    [*] --> Bakimda : Araç kabulü (Standart)
    [*] --> AgirHasarli : Araç kabulü (Ağır hasar)
    [*] --> Musait : Araç kabulü (Teslime hazır)

    state "Atölyede (Bakimda)" as Bakimda
    state "Ağır Hasarlı (Agir Hasarli)" as AgirHasarli
    state "Teslime Hazır (Musait)" as Musait
    state "Teslim Edildi (Teslim Edildi)" as TeslimEdildi

    Bakimda --> AgirHasarli : Hasar derecesi yükseltme
    AgirHasarli --> Bakimda : Ağır hasar onarımı sonrası
    Bakimda --> Musait : Tüm servisler Tamamlandı
    AgirHasarli --> Musait : Tüm servisler Tamamlandı
    Musait --> TeslimEdildi : Teslim et onayı (POST /deliver)

    Musait --> Bakimda : Yeni hasar veya devam eden bakım kaydı
    TeslimEdildi --> Bakimda : Yeni hasar veya devam eden bakım kaydı
```

### Temel İş Kuralları

1. **Devam Eden Bakım Koruması:** Bir aracın `services` tablosunda `status != 'Tamamlandı'` olan herhangi bir kaydı varsa sunucu `Musait` veya `Teslim Edildi` durumlarına geçişi `HTTP 400` ile reddeder.
2. **Otomatik Hasar Kapatma:** Araç `Musait` durumuna geçirildiğinde, varsa `Aktif` durumundaki tüm hasar kayıtları `Onarıldı` olarak işaretlenir, `repaired_date` bugünün tarihine ayarlanır ve `services` tablosuna `"Hasar onarımı ve teslim öncesi kontrol"` kaydı düşülür.
3. **Kayıt Silmeden Teslimat:** Teslim işlemi araç, müşteri veya işlem geçmişini veritabanından silmez; aracı `Teslim Edildi` durumuna taşır, teslim tarihini kaydeder ve `Servis geçmişi` sekmesinde listelenmesini sağlar.
4. **Çift Sayım Korumalı Maliyet Hesabı:** Detay ekranı ve iş emri çıktısındaki `Hasar Toplamı`, `Bakım Toplamı` ve `Genel Toplam` hesaplaması `calculateVehicleCosts()` ile yapılır. Hasar kalemindeki tahmini tutar, servis kayıtlarındaki bir fatura tutarıyla bire bir eşleşiyorsa aynı işin iki kez toplanmaması için `Genel Toplam` hesabında mükerrer tutar düşülür ve kullanıcıya dipnot gösterilir.

### Teslimat Akışı

```mermaid
sequenceDiagram
    actor Advisor as Servis Yetkilisi
    participant UI as Web Arayüzü (app.js)
    participant API as Express API (server.js)
    participant DB as SQLite (garage.db)

    Advisor->>UI: "Teslim et" butonuna tıklar
    UI->>Advisor: Plaka ve müşteri adıyla sayfa içi onay penceresi açar
    Advisor->>UI: Teslimatı onaylar
    UI->>API: POST /api/vehicles/:id/deliver
    API->>DB: Araç durumu ("Musait") ve devam eden servis kontrolü
    alt Devam eden servis var veya durum uygun değil
        API-->>UI: HTTP 400 + hata açıklaması
        UI-->>Advisor: Hata bildirimi gösterilir
    else Koşullar sağlanıyor
        API->>DB: Açık hasarları "Onarıldı" yap
        API->>DB: Araç durumunu "Teslim Edildi", delivery_date = bugün yap
        API->>DB: services tablosuna "Araç teslimi" kaydı ekle
        API-->>UI: HTTP 200 { success: true, delivered_date }
        UI->>API: GET /api/vehicles
        API-->>UI: Güncel araç listesi
        UI-->>Advisor: Özet sayaçları, Atölye ve Servis geçmişi anında güncellenir
    end
```

---

## REST API Referansı

Tüm uç noktalar JSON yanıt döndürür. Hata durumlarında `{ "error": "..." }` gövdesi ile `400`, `404` veya `500` HTTP durum kodu döner.

| Metot | Uç Nokta | Açıklama | İstek Gövdesi (Özet) |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/vehicles` | Tüm araçları ilişkili `damages` ve `services` dizileriyle birlikte döndürür. | — |
| `POST` | `/api/vehicles` | Yeni araç kabulü oluşturur; opsiyonel giriş hasarı ve başlangıç servis kaydı ekler. | `plate`, `brand`, `model`, `year`, `status`, `customer`, `phone`, `mileage`, `intake_date`, `delivery_date`, opsiyonel `damage_*` |
| `PUT` | `/api/vehicles/:id/dates` | Aracın `intake_date` ve `delivery_date` alanlarını günceller. | `intake_date`, `delivery_date` (`YYYY-MM-DD`) |
| `PUT` | `/api/vehicles/:id/status` | Araç durumunu günceller; `Musait` geçişinde devam eden servis kontrolü ve otomatik hasar kapatma uygular. | `newStatus` |
| `POST` | `/api/vehicles/:id/deliver` | `Musait` durumundaki aracı teslim eder, veriyi silmeden `Teslim Edildi` statüsüne taşır ve teslim kaydı yazar. | — |
| `DELETE` | `/api/vehicles/:id` | Araç kaydını ilişkili hasar ve servis kayıtlarıyla birlikte kalıcı olarak siler. | — |
| `POST` | `/api/damages` | Araca yeni hasar kaydı ekler; araç `Musait` veya `Teslim Edildi` ise `Bakimda` statüsüne çeker. | `vehicle_id`, `part`, `description`, `severity`, `cost_estimate` |
| `PUT` | `/api/damages/:id/repair` | İlgili hasar kaydını `Onarıldı` olarak işaretler ve onarım tarihini kaydeder. | — |
| `POST` | `/api/services` | Araca yeni servis/bakım kaydı ekler; `Devam Ediyor` ise aracı `Bakimda` statüsüne çeker. | `vehicle_id`, `type`, `cost`, `details`, `technician`, `status` |
| `PUT` | `/api/services/:id/complete` | Devam eden servis kaydını `Tamamlandı` durumuna geçirir. | — |

---

## Arayüz Yetenekleri ve Operasyonel Kurallar

### Önceliklendirme ve Tablo Davranışı
- **Varsayılan Atölye Sıralaması:** Geciken araçlar en üstte, ardından teslim tarihi en yakın aktif araçlar (aynı tarihte ağır hasarlılar öncelikli), en altta ise teslime hazır araçlar listelenir.
- **Sütun Sıralama:** Atölye (`Plaka`, `Araç`, `Müşteri`, `Durum`, `Atölyede`, `Teslim tarihi`), Müşteriler (`Müşteri`, `Araç sayısı`) ve Servis geçmişi (`Plaka`, `Müşteri`, `Tutar`, `Teslim tarihi`) tablolarında başlığa tıklayarak artan/azalan sıralama yapılabilir.
- **Sayfalama:** Tüm tablolarda sayfa başına 15 kayıt gösterilir. Arama metni, durum filtresi veya sıralama değiştiğinde sayfa numarası otomatik olarak 1'e sıfırlanır.
- **Türkçe Biçimlendirme:** Tarihler ISO veriden `"1 Ara 2026"` biçiminde üretilir; para tutarları `tr-TR` binlik ayraç ve `₺` sembolüyle (`14.500 ₺`) hizalanır; sayısal sütunlarda `font-variant-numeric: tabular-nums` uygulanır.

### Tasarım Belirteçleri (CSS Değişkenleri)

| Değişken | Değer | Kullanım |
| :--- | :--- | :--- |
| `--bg` | `#FCFCFD` | Ana sayfa zemini |
| `--surface` | `#FFFFFF` | Üst menü, tablo ve modal yüzeyi |
| `--border` | `#E3E5E8` | İnce 1px tablo ve bileşen ayrımı |
| `--text` | `#1A1D1F` | Birincil metin |
| `--accent` | `#0F5C5C` | Kurumsal petrol yeşili vurgu (aktif sekme, birincil işlem, teslime hazır) |
| `--danger` | `#B3261E` | Yalnızca geciken işler, ağır hasar ve silme işlemleri |

### İş Emri Yazdırma
Araç detay penceresindeki **İş Emri Yazdır** butonu, `#print-work-order` kapsayıcısına araç kimlik bilgilerini, hasar ve servis tablolarını, maliyet özetini ve servis/müşteri imza alanlarını yerleştirerek `window.print()` çağrısını tetikler. `@media print` kuralları üst menüyü, filtreleri, ana tabloyu ve modalları gizleyerek yalnızca temiz iş emri belgesini yazdırır.

---

## Kurulum ve Çalıştırma

### Gereksinimler
- **Node.js `22.5.0` veya üzeri** (`node:sqlite` dahili modülü için gereklidir)
- **npm**

### Adımlar

1. Proje dizinine geçin ve bağımlılığı yükleyin:
   ```bash
   npm install
   ```

2. Sunucuyu başlatın:
   ```bash
   npm start
   ```

3. Tarayıcıdan uygulamayı açın:
   ```text
   http://localhost:3001
   ```

### İlk Çalıştırma ve Veritabanı Davranışı
- Sunucu başlatıldığında `garage.db` mevcut değilse `vehicles`, `damages` ve `services` tabloları otomatik oluşturulur.
- `vehicles` tablosu boşsa (`COUNT(*) = 0`), sistem 34 örnek araç, hasar ve servis kaydını güncel tarihlere göre dağıtarak otomatik olarak yükler.
- Mevcut bir `garage.db` dosyası varsa mevcut veriler korunur; yalnızca `intake_date` veya `delivery_date` sütunları eksikse şema otomatik tamamlanır.
