# HR Management System

Modern web teknolojileri kullanılarak geliştirilen Full Stack İnsan Kaynakları Yönetim Sistemi. Proje; kullanıcı doğrulama, rol tabanlı yetkilendirme, personel yönetimi ve izin yönetimi süreçlerini REST API mimarisi ile yönetmektedir.

---

## Canlı Demo

**Frontend**

https://HR-MANAGEMENT-FRONTEND-URL

**Backend API**

https://hr-management-api-6rpx.onrender.com

**Swagger**

https://hr-management-api-6rpx.onrender.com/docs

---

# Kullanılan Teknolojiler

## Backend

- FastAPI
- Python
- SQLAlchemy ORM
- Pydantic
- JWT Authentication
- Passlib (Password Hashing)
- PostgreSQL
- Uvicorn
- RESTful API
- CORS Middleware

## Frontend

- Angular 19
- TypeScript
- Angular Standalone Components
- Angular Router
- Angular Material
- RxJS
- SCSS
- Reactive Forms
- HttpClient

## Veritabanı

- PostgreSQL

## Deployment

- Render
- Vercel

## Version Control

- Git
- GitHub

---

# Özellikler

## Kimlik Doğrulama

- JWT Authentication
- Login
- Password Hashing
- Protected Routes
- Token Based Authorization

## Rol Yönetimi

- Admin
- Employee
- Role Update
- Yetki Kontrolü

## Personel Yönetimi

- Personel Listeleme
- Personel Oluşturma
- Personel Güncelleme
- Personel Silme
- Kullanıcı Hesabı Oluşturma

## İzin Yönetimi

- İzin Talebi Oluşturma
- Bekleyen Talepler
- Onaylanan Talepler
- Reddedilen Talepler
- Yönetici Onay Sistemi

## Dashboard

- Toplam Personel
- Bekleyen İzin Sayısı
- Onaylanan İzinler
- Reddedilen İzinler
- Genel İstatistikler


## Mola Takibi (Yeni)

- Personel kendi günlük mola hakkını (1–4 kısa mola + 1 yemek) ve planlı saatlerini seçer
- Sabah yüklenen Excel ile personelin vardiya, mola hakkı ve mola saatleri otomatik atanır (kilitli plan)
- Canlı geri sayım, dairesel mola sayacı, süre aşımı takibi
- Son 2 dakika ve süre doldu bildirimleri (tarayıcı bildirimi + sesli uyarı + ekranı açık tutma)
- Plana göre sapma (ör. "Plan 10:30 • 4 dk geç") ve gün sonu raporu (yazdırılabilir)
- Gece vardiyası desteği
- Ekip Mola Monitörü: kim molada, kim süreyi aştı, uyum oranı (20 sn'de bir canlı yenilenir)

## Performans & Gelişim (Yeni)

- Personel hedef altında kaldığı konuları tek ekranda görür:
  anket / KPI puanları, puantaj eksikleri, mola aşımları, %70 altı quiz sonuçları
- Önem derecesi (Kritik / Orta / Düşük), güçlü yönler ve dönemsel anket trendi
- Yönetici ve takım liderleri hedef altı konulara doğrudan koçluk notu bırakır
- Personel notu "Okudum" ile onaylar ve isterse yanıt yazar
- Ekip Performansı ekranı: hedef altı personel önceliklendirmesi, geri bildirim almamış personel uyarısı

### Günlük Mola Planı Excel Formatı

Sayfa adı: `Gunluk_Mola_Plani` (şablon `GET /bulk/shift-template` ile ekip önceden doldurulmuş olarak indirilir)

| tc_no | sicil_no | tarih | baslangic | bitis | mola_hakki | mola_1 | mola_2 | mola_3 | mola_4 | yemek | mola_suresi_dk | yemek_suresi_dk |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 11111111111 | P001 | 2026-12-17 | 09:00 | 18:00 | 3 | 10:30 | 15:00 | 16:45 | | 12:30 | 15 | 30 |

### Yeni API Uçları

| Metot | Uç | Rol |
|---|---|---|
| GET | `/breaks/me/today` | Personel |
| PUT | `/breaks/me/plan` | Personel (plan kilitli değilse) |
| POST | `/breaks/me/start` · `/breaks/me/finish` | Personel |
| GET | `/breaks/me/history` | Personel |
| GET | `/breaks/team/live` | Yönetici, Takım Lideri |
| POST | `/bulk/upload-shifts` | Yönetici, Takım Lideri |
| GET | `/bulk/shift-template` | Yönetici, Takım Lideri |
| GET | `/performance/me/insights` | Personel |
| POST | `/performance/notes/{id}/acknowledge` | Personel |
| GET | `/performance/team/overview` | Yönetici, Takım Lideri |
| GET | `/performance/employees/{id}/insights` | Yönetici, Takım Lideri |
| POST | `/performance/employees/{id}/notes` | Yönetici, Takım Lideri |
| DELETE | `/performance/notes/{id}` | Notun yazarı, Yönetici |

Tüm uçlar şirket (tenant) bazında izoledir; takım lideri yalnızca kendi ekibini görür.

---

# Proje Mimarisi

```
HR-Management-System
│
├── backend
│   ├── app
│   │   ├── routers
│   │   ├── models
│   │   ├── schemas
│   │   ├── services
│   │   ├── database
│   │   ├── core
│   │   └── main.py
│   │
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend
│   ├── src
│   ├── public
│   ├── angular.json
│   ├── package.json
│   └── tsconfig.json
│
├── docker-compose.yml
└── README.md
```

---

# Kurulum

## Repository

```bash
git clone https://github.com/dursunmuslu/HR-Management-System.git

cd HR-Management-System
```

---

## Backend

```bash
cd backend

python -m venv venv
```

Windows

```bash
venv\Scripts\activate
```

Kurulum

```bash
pip install -r requirements.txt
```

Çalıştırma

```bash
uvicorn app.main:app --reload
```

---

## Frontend

```bash
cd frontend

npm install

ng serve
```

Frontend

```
http://localhost:4200
```

---

## Docker

```bash
docker compose up -d
```

---

# API Dokümantasyonu

Swagger

```
/docs
```

ReDoc

```
/redoc
```

---

# Güvenlik

- JWT Authentication
- Password Hashing
- Role Based Authorization
- RESTful API
- CORS Configuration
- Input Validation
- Protected Endpoints

---

# Geliştirme Sürecinde Kullanılan Yaklaşımlar

- Katmanlı Mimari (Layered Architecture)
- REST API Tasarımı
- Dependency Injection
- Repository Pattern
- DTO (Pydantic Schemas)
- Reactive Programming (RxJS)
- Component Based Architecture
- Responsive UI Design

---

# Gelecekte Planlanan Özellikler

- Dosya Yükleme
- E-posta Bildirimleri
- Audit Log
- Maaş Yönetimi
- Çoklu Dil Desteği
- Dark Mode

---

# Geliştirici

**Dursun MUSLU**

GitHub

https://github.com/dursunmuslu

---

# Lisans

Bu proje eğitim ve portföy amacıyla geliştirilmiştir.
