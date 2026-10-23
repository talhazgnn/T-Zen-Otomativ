# TüZen - Oto Servis, Ekspertiz ve Müşteri Portföy Yönetim Sistemi
**Teknolojiler:** Saf HTML5, CSS3, Saf JavaScript (Vanilla JS), Node.js (Express.js) ve SQLite 3

Bu proje, bir üniversite/okul dönem projesi kapsamında hazırlanmış olup; modern web geliştirme temellerini, ilişkisel veritabanı (SQL) mantığını, REST API mimarisini ve saf JavaScript ile DOM yönetimini öğretmek amacıyla geliştirilmiştir.

---

## 📁 Proje Klasör ve Dosya Mimarisi

```
oto-servis-vanilla/
├── server.js               # Arka Yüz (Backend): Node.js/Express REST API ve SQLite sorguları
├── garage.db               # Gerçek SQLite veritabanı dosyası (Disk tabanlı kalıcı kayıt)
├── package.json            # Proje kimlik kartı ve bağımlılık listesi (Express)
├── package-lock.json       # İndirilen paketlerin versiyon ve güvenlik kilit dosyası
├── README.md               # Proje tanıtım ve teknik dökümantasyon dosyası
├── public/                 # Ön Yüz (Frontend - %100 Saf Web Teknolojileri)
│   ├── index.html          # Semantik HTML5 iskeleti, sol menü, sekmeler ve modallar
│   ├── style.css           # Saf CSS3, CSS Değişkenleri, Grid/Flexbox ve Açık/Koyu tema
│   ├── app.js              # Saf JavaScript: Fetch API, DOM render, filtreleme, Kişiler modülü
│   └── logo.png            # TüZen saydam monogram marka logosu
└── node_modules/           # Backend için internetten indirilen Express paket kodları
```

---

## 🗂️ Dosyaların Sınıflandırması: Bizim Yazdıklarımız vs. İndirilenler

| Dosya / Klasör | Kimin / Nasıl Oluştu? | Ne İşe Yarar? |
| :--- | :--- | :--- |
| **`public/index.html`** | ✍️ **Biz Yazdık** | Sayfanın tüm iskeleti, butonları, tabloları ve açılır form pencereleri. |
| **`public/style.css`** | ✍️ **Biz Yazdık** | Tasarım, renk paletleri, tipografi, açık/koyu tema değişkenleri ve animasyonlar. |
| **`public/app.js`** | ✍️ **Biz Yazdık** | Tarayıcı tarafındaki tüm mantık; veritabanından veri çekme, tabloyu doldurma, arama, filtreler. |
| **`server.js`** | ✍️ **Biz Yazdık** | Arka yüz sunucusu; gelen istekleri karşılayıp SQLite veritabanına SQL sorgusu atar. |
| **`package.json`** | ✍️ **Biz Yazdık / Yapılandırdık** | Projenin adı, başlangıç komutu (`npm start`) ve sunucuda kullanılan Express bağımlılığı. |
| **`README.md`** | ✍️ **Biz Yazdık** | Projenin kullanım kılavuzu, mimari şeması ve teknik dökümantasyonu. |
| **`public/logo.png`** | ✍️ **Bizim Görselimiz** | TüZen markasının şeffaf PNG formatındaki özel logosu. |
| **`node_modules/`** | 📥 **İnternetten İndirildi (NPM)** | Sadece sunucu tarafında Express paketinin çalışması için `npm install` ile inen kodlar. |
| **`package-lock.json`** | ⚙️ **NPM Tarafından Otomatik Üretildi** | İndirilen paketlerin tam sürüm numaralarını kilitleyen yardımcı dosya. |
| **`garage.db`** | ⚙️ **SQLite Tarafından Otomatik Üretildi** | `server.js` ilk çalıştığında diske yazılan gerçek ilişkisel SQL veritabanı dosyası. |

---

## 🗄️ SQLite Veritabanı Tablo Mimarisi

Sistemde 3 adet ilişkili SQL tablosu bulunmaktadır:

1. **`vehicles` (Araçlar Tablosu):**
   * `id`: Benzersiz araç numarası (Primary Key)
   * `plate`: Plaka (Örn: `34 ABC 123` - UNIQUE)
   * `brand`, `model`, `year`: Araç kimlik bilgileri
   * `status`: Durum (`Musait`, `Bakimda`, `Agir Hasarli`)
   * `customer`, `phone`: Müşteri iletişim verileri

2. **`damages` (Hasar ve Ekspertiz Tablosu):**
   * `id`: Hasar kayıt numarası
   * `vehicle_id`: Hasarın ait olduğu araç (Foreign Key -> `vehicles.id`)
   * `part`: Hasarlı parça (Örn: Sol Ön Çamurluk, Şasi)
   * `severity`: Hasar derecesi (`Hafif`, `Orta`, `Ağır`)
   * `status`: `Aktif` veya `Onarıldı`

3. **`services` (Servis & Bakım Tablosu):**
   * `id`: Servis işlem numarası
   * `vehicle_id`: İşlemin yapıldığı araç (Foreign Key -> `vehicles.id`)
   * `type`, `cost`, `details`, `date`: İşlem, teknisyen ve fatura detayları

---

## ⚡ Önemli Proje Özellikleri

1. **%100 Saf JavaScript (Frontend):**
   * React, Angular veya jQuery yoktur. Doğrudan tarayıcının yerel DOM API'leri ve `fetch()` fonksiyonu kullanılmıştır.
2. **Kişiler & Araç Portföy Modülü:**
   * Müşteriler otomatik gruplanır; her kişinin sahip olduğu araçlar, plakaları ve servis durumları anlık izlenebilir.
3. **Kaydırmalı Açık / Koyu Tema (Düğme İçi Emojili):**
   * CSS Değişkenleri (`var(--...)`) ile yönetilir. Düğmenin içinde ☀️ ve 🌙 simgeleri yer alır, tercih `localStorage`'da saklanır.
4. **Akıllı Hasar-Onarım Senkronizasyonu:**
   * Bir araç "Müsait" durumuna getirildiğinde arka plandaki tüm aktif hasar kayıtları otomatik olarak "Onarıldı"ya çekilir ve servis geçmişine teslim onayı işlenir.

---

## 🚀 Projeyi Çalıştırma

1. Terminalde proje klasörüne gidin:
   ```bash
   cd oto-servis-vanilla
   ```
2. Bağımlılıkları yükleyin (ilk kurulumda):
   ```bash
   npm install
   ```
3. Sunucuyu başlatın:
   ```bash
   node server.js
   ```
4. Tarayıcınızda açın:
   ```
   http://localhost:3001
   ```
