# عيادتي · Iyadati

نظام إدارة العيادات وتنظيم طوابير المراجعين — تطبيق ويب تقدمي (PWA) يعمل أونلاين وأوفلاين.

**الشاشات:** الاستقبال (السكرتير) · شاشة الانتظار (التلفاز) · غرفة الطبيب · الإعدادات · عرض الشاشات الثلاث معاً.

## التشغيل السريع
```bash
npm install
npm run dev          # http://localhost:5173
```
يفتح التطبيق مباشرة في **وضع التجربة** ببيانات جاهزة. رموز PIN التجريبية:

| الدور | PIN |
|---|---|
| الاستقبال | 1111 |
| الطبيب | 2222 |
| شاشة الانتظار | 3333 |

من الصفحة الرئيسية اضغط **«عرض الشاشات الثلاث معاً»** لعرض النظام أمام الطبيب على حاسوب واحد، أو افتح كل شاشة في نافذة/جهاز مستقل.

## البناء والنشر
```bash
npm run build          # dist/  → تطبيق PWA كامل (Service Worker + manifest)
npm run build:single   # ملف HTML واحد للعرض السريع (بدون Service Worker)
```
انشر مجلد `dist/` على أي استضافة HTTPS (Vercel / Netlify / Cloudflare Pages / GitHub Pages). الـ Service Worker يتطلب HTTPS أو localhost.

### التثبيت كتطبيق
- **ويندوز/أندرويد (Chrome/Edge):** زر «تثبيت» في شريط العنوان أو من الإعدادات داخل التطبيق.
- **آيفون/آيباد (Safari):** مشاركة ← «إضافة إلى الشاشة الرئيسية».
- **التلفاز الذكي:** افتح الرابط `/#/tv` في متصفح التلفاز، ادخل برمز الشاشة، ثم المس الشاشة مرة لتفعيل الصوت وملء الشاشة.

## تفعيل المزامنة السحابية (اختياري)
1. أنشئ مشروعاً على [Supabase](https://supabase.com) وشغّل `supabase/schema.sql` من SQL Editor.
2. انسخ `.env.example` إلى `.env` وضع `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY`.
3. أنشئ حسابات الموظفين من Authentication، ثم من **الإعدادات ← ربط بالسحابة** سجّل الدخول بحساب المالك.
4. أضف الموظفين بـ `select add_member('<clinic-id>', 'email@x.iq', 'reception');`

التفاصيل الكاملة للمعمارية وحل التعارض: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## اختصارات لوحة المفاتيح
- الاستقبال: `F2` للانتقال لحقل الاسم، `Enter` للإضافة.
- الطبيب: `مسافة` استدعاء التالي · `R` إعادة النداء · `F` إنهاء الكشف.

## التقنيات
Vite 8 · React 19 · TypeScript · Tailwind CSS 4 · Dexie 4 (IndexedDB) · vite-plugin-pwa (Workbox) · Supabase (PostgreSQL + Realtime) · خط IBM Plex Sans Arabic مضمّن.
