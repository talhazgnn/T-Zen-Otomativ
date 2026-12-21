# Tüzen Otomotiv — Müşteri Bilgilendirme, Araç Takip ve Oto Servis Yönetim Sistemi

Tüzen Otomotiv atölye operasyonları için geliştirilmiş; herkese açık müşteri bilgilendirme sitesi, takip numarası ile araç durumu sorgulama ekranı ve oturum korumalı iç yönetim panelini (`/yonetim`) tek bir Node.js sunucusunda birleştiren web uygulaması.

Uygulama, harici frontend çerçevesi, derleme aracı veya ek kimlik doğrulama kütüphanesi gerektirmeden Node.js dahili `node:sqlite` ve `node:crypto` modülleri, Express 4 ve saf HTML/CSS/JavaScript ile çalışır.

---

## Sistem Mimarisi

Sistem, erişim düzeyine göre kesin biçimde ayrılmış iki yüzeyden oluşur:

1. **Herkese Açık Yüzey (`public/` + `POST /api/track`):** Müşteri bilgilendirme sitesi ve 10 karakterli takip numarası ile araç durumu sorgulama arayüzü. Yönetim paneline giden hiçbir bağlantı veya ipucu içermez.
2. **Korumalı Yönetim Yüzeyi (`admin/` + `/yonetim` + `/api/admin/*`):** `admin/` klasörü `express.static` ile dışa açılmaz; yalnızca geçerli imzalı oturum çerezine sahip isteklerde sunulur.

```mermaid
flowchart LR
    subgraph Public["Herkese Açık Yüzey"]
        PUB_UI["Müşteri Sitesi (public/)"]
        TRACK_API["POST /api/track (IP Hız Sınırlı)"]
        PUB_UI <-->|"Takip Kodu Sorgusu"| TRACK_API
    end

    subgraph Admin["Oturum Korumalı Yönetim Yüzeyi"]
        LOGIN["GET /yonetim/giris + POST /api/admin/login"]
        ADM_UI["Yönetim Paneli (admin/ -> /yonetim)"]
        ADM_API["/api/admin/* (Oturum Zorunlu)"]
        LOGIN -->|"HMAC-SHA256 Çerez"| ADM_UI
        ADM_UI <-->|"JSON / HTTP"| ADM_API
    end

    subgraph Storage["Veri Katmanı (node:sqlite)"]
        DB[("SQLite (DB_PATH / garage.db)")]
    end

    TRACK_API -->|"Yalnızca İzinli Alanlar"| DB
    ADM_API <-->|"Prepared Statements"| DB
```

---

## Teknoloji Yığını

| Katman | Teknoloji | Gerekçe |
| :--- | :--- | :--- |
| Çalışma Ortamı | Node.js `>= 22.5.0` | Dahili `node:sqlite` (`DatabaseSync`) ve `node:crypto` (`scryptSync`, `createHmac`, `randomBytes`, `timingSafeEqual`). |
| Sunucu | Express `^4.21.2` | Tek harici bağımlılık; yönlendirme, JSON işleme ve statik dosya sunumu. |
| Veritabanı | SQLite (`DB_PATH` veya `garage.db`) | Sıfır kurulumlu ilişkisel depolama; boş veritabanında 34 örnek araç ve takip kodu otomatik oluşturulur. |
| Arayüz | Saf HTML5, CSS3, ES6+ JS | Derleme adımı olmadan doğrudan bakım; masaüstü, tablet ve `360px` mobil ekranlara duyarlı tasarım. |
| Belge Çıktısı | `window.print()` + `@media print` | Harici PDF kütüphanesi olmadan doğrudan A4 iş emri yazdırma. |

---

## Proje Dizin Yapısı

```text
.
├── server.js                  # Express sunucusu, güvenlik/oturum, SQLite şema/seed ve REST API
├── package.json               # Bağımlılık (express) ve başlatma betiği
├── package-lock.json          # Kilitli bağımlılık ağacı
├── .gitignore                 # node_modules, .env ve kök /garage.db hariç tutma kuralları
├── README.md                  # Teknik dokümantasyon
├── veritabani/
│   └── garage.db              # İnceleme amaçlı örnek SQLite veritabanı (5 tablo ve kayıtlar)
├── admin/                     # express.static ile SERVİS EDİLMEZ; sadece oturumlu /yonetim altından sunulur
│   ├── login.html             # Sade yönetim giriş ekranı (/yonetim/giris)
│   ├── index.html             # Yönetim paneli (Atölye, Müşteriler, Servis geçmişi, Modallar, İş Emri)
│   ├── style.css              # Panel tasarım sistemi, tablet/mobil kart düzeni ve @media print kuralları
│   └── app.js                 # Panel istemcisi (/api/admin/* çağrıları, sıralama, sayfalama, SMS)
└── public/                    # Herkese açık statik müşteri sitesi
    ├── index.html             # Kurumsal müşteri sitesi ve araç takip sorgulama bölümü
    ├── site.css               # Mobil öncelikli müşteri sitesi stilleri ve açılış ekranı
    ├── site.js                # Araç sorgulama istemcisi (?takip= otomatik sorgu, kaydırma geçişleri)
    ├── logo.png               # Ortak kurumsal logo
    └── images/
        ├── workshop-bay.jpg           # Atölye giriş bölümü fotoğrafı
        └── workshop-inspection.jpg    # Süreç bölümü ekspertiz/bakım fotoğrafı
```

---

## Ortam Değişkenleri

Sunucu, güvenlik gereği kod içinde sabit kullanıcı adı, şifre veya imzalama anahtarı tutmaz. Zorunlu değişkenlerden biri eksikse sunucu açık bir hata yazarak başlangıcı durdurur.

| Değişken | Zorunlu | Varsayılan | Açıklama |
| :--- | :--- | :--- | :--- |
| `ADMIN_USER` | Evet | — | Yönetim paneli giriş kullanıcı adı |
| `ADMIN_PASSWORD` | Evet | — | Yönetim paneli giriş şifresi (açılışta `scrypt` ile özetlenir) |
| `SESSION_SECRET` | Evet | — | Oturum çerezini imzalamak için kullanılan gizli HMAC anahtarı (en az 32 karakter önerilir) |
| `PORT` | Hayır | `3001` | HTTP dinleme portu (Render otomatik atar) |
| `DB_PATH` | Hayır | `./garage.db` | SQLite veritabanı dosya yolu (Render Persistent Disk için örn. `/var/data/garage.db`) |
| `SITE_URL` | Hayır | İstek adresi | SMS mesajındaki sorgu bağlantısı için özel alan adı sabitleme (boş bırakılırsa isteğin `protocol` ve `host` bilgisi kullanılır) |

---

## Veritabanı Şeması

Veritabanı `vehicles`, `damages`, `services`, `tracking_codes` ve `sms_log` olmak üzere beş ilişkisel tablodan oluşur. Tarihler ISO 8601 (`YYYY-MM-DD`), tutarlar Türkçe binlik ayraçlı metin (`8.500 ₺`), takip telefonları ise boşluk, tire, `+90` ve baştaki `0` farklarından arındırılmış 10 haneli biçimde saklanır.

```mermaid
erDiagram
    vehicles ||--o{ damages : "vehicle_id (ON DELETE CASCADE)"
    vehicles ||--o{ services : "vehicle_id (ON DELETE CASCADE)"
    vehicles ||--o{ sms_log : "vehicle_id (ON DELETE CASCADE)"
    tracking_codes ||--o{ vehicles : "normalizePhone(phone)"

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

    tracking_codes {
        INTEGER id PK
        TEXT phone UK
        TEXT customer
        TEXT code UK
        TEXT created_at
    }

    sms_log {
        INTEGER id PK
        INTEGER vehicle_id FK
        TEXT phone
        TEXT message
        TEXT created_at
    }
```

---

## Güvenlik Kararları

1. **Dosya ve Yol İzolasyonu:** `admin/` klasörü `express.static` ile dışa açılmaz (`/admin/app.js` isteği `404` döner). `/yonetim` altındaki tüm yetkisiz istekler `/yonetim/giris` sayfasına yönlendirilir.
2. **Arama Motoru ve Önbellek Koruması:** `/yonetim` ve `/api/admin` altındaki tüm yanıtlara `X-Robots-Tag: noindex` ve `Cache-Control: no-store` başlıkları eklenir. Herkese açık müşteri sitesinde panele giden hiçbir bağlantı veya ipucu yer almaz.
3. **Şifre ve Oturum Yönetimi:**
   - Giriş şifresi `node:crypto` `scryptSync` ve zamanlama saldırılarına karşı `timingSafeEqual` ile doğrulanır.
   - Oturum çerezi (`tuzen_session`) HMAC-SHA256 ile imzalanır; `HttpOnly`, `SameSite=Lax` ve üretim/HTTPS ortamında `Secure` bayrakları taşır.
   - Oturum 30 dakika işlem yapılmazsa otomatik kapanır; yetkili her istekte süre 30 dakika ileri alınır.
4. **Kaba Kuvvet ve Sorgu Sınırları:**
   - `POST /api/admin/login`: Aynı IP'den 5 hatalı girişten sonra 10 dakika kilit (`429`); hatalı denemelerde her zaman genel `"Kullanıcı adı veya şifre hatalı."` mesajı döner.
   - `POST /api/track`: Aynı IP'den dakikada 5 sorgudan fazlasına `429` döner. Render ters vekili arkasında doğru istemci IP'sini okumak için `app.set('trust proxy', 1)` aktiftir.
5. **Takip Kodu ve Kişisel Veri Koruması:**
   - Takip kodları `crypto.randomBytes` kullanılarak `0, O, 1, I, L` karakterleri hariç 31 karakterlik alfabeden 10 haneli, tahmin edilemez biçimde üretilir.
   - `POST /api/track` yanıtında telefon numarası, müşteri tam adı (yalnızca `"Sayın Ahmet Y."` biçiminde maskelenir), şasi numarası (VIN), teknisyen adları ve iç notlar sunucudan hiç gönderilmez.
   - Bir müşteriye ait tüm araçlar `Teslim Edildi` durumundaysa ve son teslimin üzerinden 30 günden fazla geçtiyse takip kodu geçersiz sayılır ve standart `"Takip numarası bulunamadı."` mesajı döner.

---

## Araç Yaşam Döngüsü ve İş Kuralları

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

- **Devam Eden Bakım Koruması:** Tamamlanmamış servisi bulunan araç `Musait` veya `Teslim Edildi` durumuna geçirilemez (`HTTP 400`).
- **Otomatik Hasar Kapatma:** Araç `Musait` durumuna alındığında aktif hasarlar otomatik `Onarıldı` olarak kapatılır ve teslim öncesi kontrol servis kaydı eklenir.
- **Kayıt Silmeden Teslimat:** Teslim edilen araçlar silinmez; `Teslim Edildi` statüsüyle `Servis geçmişi` sekmesine taşınır.
- **Çift Sayım Korumalı Maliyet Hesabı:** Hem panelde hem `POST /api/track` yanıtında `calculateVehicleCosts` fonksiyonu aynı tutardaki hasar tahmini ile bakım faturasını eşleştirerek genel toplamda çift sayımı önler.

### Müşteri Takip Sorgu Akışı

```mermaid
sequenceDiagram
    actor Customer as Müşteri
    participant Site as Müşteri Sitesi (public/)
    participant API as POST /api/track (server.js)
    participant DB as SQLite (garage.db)

    Customer->>Site: SMS bağlantısını (?takip=KOD) açar veya kodu girer
    Site->>API: POST /api/track { code }
    API->>API: IP hız sınırı kontrolü (5 istek/dk) ve kod normalizasyonu
    API->>DB: tracking_codes + ilişkili vehicles, damages, services
    alt Kod geçersiz veya son teslimden 30+ gün geçti
        API-->>Site: HTTP 404 { error: "Takip numarası bulunamadı." }
        Site-->>Customer: Tek satır genel uyarı
    else Geçerli kayıt
        API->>API: Alan filtreleme (PII çıkarılır) + maskeli ad + maliyet hesabı
        API-->>Site: HTTP 200 { customer, vehicles }
        Site-->>Customer: Araç durumu, işlemler, hasarlar ve toplam tutar
    end
```

---

## API Referansı

### Herkese Açık Uç Noktalar

| Metot | Uç Nokta | Açıklama |
| :--- | :--- | :--- |
| `POST` | `/api/track` | Takip koduyla müşteriye ait araçların filtrelenmiş servis durumunu ve maliyet özetini döndürür (dakikada 5 istek sınırı). |
| `POST` | `/api/admin/login` | Kullanıcı adı ve şifreyi doğrular, imzalı oturum çerezi verir (IP başına 5 hatalı denemede 10 dk kilit). |
| `POST` | `/api/admin/logout` | Oturum çerezini temizler. |

### Oturum Korumalı Yönetim Uç Noktaları (`/api/admin/*`)

Giriş yapılmamış tüm istekler `HTTP 401` döner.

| Metot | Uç Nokta | Açıklama |
| :--- | :--- | :--- |
| `GET` | `/api/admin/vehicles` | Tüm araçları hasar, servis, takip kodu ve SMS kayıtlarıyla birlikte döndürür. |
| `POST` | `/api/admin/vehicles` | Yeni araç kabulü oluşturur; telefona göre mevcut takip kodunu bağlar veya yeni üretir. |
| `PUT` | `/api/admin/vehicles/:id/dates` | Giriş ve tahmini teslim tarihlerini günceller. |
| `PUT` | `/api/admin/vehicles/:id/status` | Araç durumunu günceller; bakım koruması ve otomatik hasar kapatma uygular. |
| `POST` | `/api/admin/vehicles/:id/deliver` | `Musait` durumundaki aracı teslim eder, kaydı silmeden `Teslim Edildi` statüsüne taşır. |
| `POST` | `/api/admin/vehicles/:id/sms` | Takip kodlu bilgilendirme mesajını `sms_log` tablosuna kaydeder (gerçek SMS göndermez). |
| `DELETE` | `/api/admin/vehicles/:id` | Aracı ilişkili hasar, servis ve SMS kayıtlarıyla birlikte siler. |
| `POST` | `/api/admin/damages` | Araca hasar kaydı ekler; araç `Musait` veya `Teslim Edildi` ise `Bakimda` yapar. |
| `PUT` | `/api/admin/damages/:id/repair` | Hasar kaydını `Onarıldı` olarak işaretler. |
| `POST` | `/api/admin/services` | Araca servis/bakım kaydı ekler; devam ediyorsa aracı `Bakimda` yapar. |
| `PUT` | `/api/admin/services/:id/complete` | Devam eden servis kaydını `Tamamlandı` durumuna geçirir. |

---

## Yerel Kurulum ve Çalıştırma

### Gereksinimler
- **Node.js `22.5.0` veya üzeri**
- **npm**

### Adımlar (PowerShell)

```powershell
npm install
$env:ADMIN_USER="admin"
$env:ADMIN_PASSWORD="guclu-bir-sifre"
$env:SESSION_SECRET="en-az-32-karakterlik-rastgele-gizli-anahtar"
npm start
```

- **Müşteri sitesi:** `http://localhost:3001/`
- **Yönetim paneli:** `http://localhost:3001/yonetim`

---

## Render Dağıtımı ve Veri Kalıcılığı Notu

- `garage.db` dosyası `.gitignore` içindedir ve Git deposunda tutulmaz.
- Render ücretsiz web servislerinde dosya sistemi geçicidir (ephemeral); yeni dağıtım veya uyku sonrası konteyner yeniden başladığında yerel `garage.db` sıfırlanır.
- Sunucu açılışında veritabanı boşsa 34 örnek araç, hasar, servis kaydı ve bunlara ait takip kodları otomatik olarak oluşturulduğu için demo ve sunum ortamı her yeniden başlatmada çalışır durumda açılır.
- Gerçek üretim ortamında verilerin kalıcı olması için Render üzerinde **Persistent Disk** bağlayıp `DB_PATH` ortam değişkenini disk yoluna (örneğin `/var/data/garage.db`) yönlendirmeniz gerekir.
