# عيادتي (Iyadati) — معمارية النظام

> نظام إدارة طوابير العيادات كتطبيق ويب تقدمي (PWA) يعمل **أوفلاين أولاً**، مع مزامنة سحابية لحظية اختيارية.

## 1. نظرة عامة

```mermaid
flowchart LR
  subgraph Clinic["داخل العيادة (شبكة محلية أو بدون إنترنت)"]
    R["حاسوب الاستقبال<br/>React + Dexie"]
    D["جهاز الطبيب<br/>React + Dexie"]
    TV["تلفاز الصالة<br/>React + Dexie"]
  end
  subgraph Cloud["السحابة (اختياري)"]
    API["Supabase<br/>PostgreSQL + RPC sync_push"]
    RT["Realtime<br/>postgres_changes"]
  end
  R <-- "Outbox → push / pull" --> API
  D <-- "Outbox → push / pull" --> API
  TV <-- "pull" --> API
  API --> RT
  RT -- "تحديث لحظي" --> R & D & TV
  R -. "BroadcastChannel (نفس الجهاز)" .- D
```

### المبادئ
| المبدأ | التطبيق |
|---|---|
| **المحلي هو مصدر الحقيقة للواجهة** | كل الشاشات تقرأ من IndexedDB عبر `liveQuery` ولا تنتظر الشبكة أبداً. |
| **كل كتابة ذرية مع صندوق إرسال** | `writeRows()` تكتب السجل + إدخال Outbox في Transaction واحدة؛ لا يضيع تعديل حتى لو انطفأ الجهاز. |
| **ساعة منطقية هجينة (HLC)** | كل تعديل يُختم بـ `ms-counter-deviceId`، فالترتيب صحيح حتى لو كانت ساعات الأجهزة غير متطابقة. |
| **دمج حتمي متطابق** | قواعد الدمج نفسها في المتصفح (`merge.ts`) وفي الخادم (`merge_record` بـ PL/pgSQL). |
| **لا اعتماد على الإنترنت للتشغيل** | الخطوط والأيقونات والأصوات (Web Audio) كلها مضمّنة ومخزّنة في Service Worker. |

## 2. الطبقات

```
┌──────────────────────── الواجهات (screens/) ────────────────────────┐
│ Home/PIN · Reception · Doctor · TvDisplay · Settings · Showcase     │
├──────────────────────── المنطق (lib/queue.ts) ──────────────────────┤
│ addVisit · callNext · recall · finish · postpone · skip · reinsert  │
│ makeEmergency · cancel · sendAlert · ackAlert · resolveTicketCollisions │
├──────────────── التخزين المحلي (lib/db.ts — Dexie/IndexedDB) ───────┤
│ visits · patients · alerts · clinics · outbox · meta                │
├──────────────────────── المزامنة (sync/) ───────────────────────────┤
│ bus.ts   : BroadcastChannel بين التبويبات (+ بديل storage event)     │
│ cloud.ts : Push(outbox→RPC) / Pull(server_seq) / Realtime           │
│ merge.ts : حل التعارض   ·   state.ts : حالة الاتصال للواجهة          │
└─────────────────────────────────────────────────────────────────────┘
```

## 3. قاعدة البيانات المحلية (IndexedDB عبر Dexie)

| الجدول | المفتاح والفهارس | الغرض |
|---|---|---|
| `visits` | `id`, `[clinicId+day]`, `[clinicId+day+status]`, `patientId` | زيارات/أدوار اليوم (الطابور) |
| `patients` | `id`, `clinicId`, `name`, `phone` | سجل المراجعين الدائم للبحث السريع |
| `alerts` | `id`, `[clinicId+createdAt]` | تنبيهات الطبيب ↔ السكرتير |
| `clinics` | `id` | إعدادات العيادة: الاسم، رسائل التلفاز، الخصوصية، رموز PIN (SHA-256) |
| `outbox` | `++seq`, `[table+rowId]` | التعديلات بانتظار الرفع (إدخال واحد لكل سجل) |
| `meta` | `key` | مؤشر آخر سحب `pull.<clinicId>` وغيره |

### سجل الزيارة `Visit`
```ts
{
  id, clinicId, day: 'YYYY-MM-DD', ticketNo, patientId,
  // مجموعة البيانات (تُدمج بـ dHlc)
  name, phone?, age?, visitType: 'new'|'followup'|'emergency', note?, payment: 'paid'|'unpaid'|'free', dHlc,
  // مجموعة الطابور (تُدمج بـ qRev ثم qHlc)
  status: 'waiting'|'called'|'done'|'skipped'|'cancelled',
  priority: 0|1, sortKey, calledAt?, callCount, startedAt?, finishedAt?, qRev, qHlc,
  // بيانات المزامنة
  hlc, deviceId, deleted?: 0|1, createdAt, createdBy
}
```

**ترتيب الطابور:** `status = waiting` مرتباً بـ `priority DESC, sortKey ASC`.
- الحالة الطارئة: `priority = 1` و `sortKey = -createdAt` (الطارئ الأقدم أولاً، وكل الطوارئ قبل العاديين).
- التأجيل: `sortKey` يصبح بين المريضين التاليين بخطوتين (أرقام عشرية، لا حاجة لإعادة ترقيم الجميع).
- إعادة الإدراج: بعد المريض التالي مباشرة.

## 4. قاعدة البيانات السحابية (Supabase / PostgreSQL)

ملف كامل: [`supabase/schema.sql`](../supabase/schema.sql)

| الكائن | الوصف |
|---|---|
| `clinic_members(clinic_id, user_id, role)` | ربط حسابات البريد الإلكتروني بالعيادة (owner/doctor/reception/display). |
| `records(kind, id, clinic_id, hlc, data jsonb, server_seq, …)` | جدول عام لكل السجلات القابلة للمزامنة. `server_seq` يزيد مع كل تعديل → سحب تدريجي فعّال. |
| `merge_record(kind, old, new)` | دمج مطابق لـ `merge.ts`. |
| `sync_push(rows, device)` | نقطة الكتابة الوحيدة: يتحقق من العضوية، يقفل السجل `FOR UPDATE`، يدمج، ثم يحفظ. |
| `create_clinic` / `add_member` | تسجيل عيادة جديدة (المالك) وإضافة الموظفين. |
| RLS | القراءة لأعضاء العيادة فقط؛ لا كتابة مباشرة على الجدول. Realtime يحترم نفس السياسة. |

> لماذا JSONB عام بدلاً من جداول منفصلة؟ لأن المزامنة تصبح عامة لكل الأنواع، وإضافة حقل جديد لا تحتاج Migration. للتقارير يمكن إنشاء Views فوق `records` (مثلاً `create view visits_v as select data->>'name' …`).

## 5. آلية المزامنة

```mermaid
sequenceDiagram
  participant UI as الواجهة
  participant IDB as IndexedDB
  participant OB as Outbox
  participant S as Supabase
  UI->>IDB: writeRows (Transaction)
  IDB->>OB: إضافة rowId
  Note over UI,IDB: الواجهة تتحدث فوراً (liveQuery) — أونلاين أو أوفلاين
  loop عند: تعديل محلي · عودة الإنترنت · كل 20 ثانية · Realtime
    OB->>S: rpc sync_push(batch ≤ 200)
    S-->>OB: OK → حذف من Outbox
    S->>IDB: select records where server_seq > last
    IDB->>IDB: mergeX(local, remote) + حل تكرار الأرقام
  end
  S-->>IDB: Realtime postgres_changes (لحظي)
```

- **أوفلاين:** كل شيء يعمل محلياً، ومؤشر الحالة يعرض «وضع أوفلاين · N بانتظار المزامنة».
- **Background Sync:** عند عودة الاتصال (`online` event) أو فتح التطبيق، يُفرَّغ الـ Outbox تلقائياً. (Background Sync API غير مدعوم في Safari/iOS، لذلك الاعتماد على Outbox دائم بدلاً منه.)
- **بين التبويبات على نفس الجهاز:** Dexie يحدّث `liveQuery` تلقائياً عبر التبويبات، و`BroadcastChannel` ينقل الأحداث العابرة (نداء/تنبيه) فوراً — هذا ما يجعل وضع التجربة يعمل بدون أي خادم.

## 6. حل تعارض المزامنة (Conflict Resolution)

### القواعد
1. **دمج بمجموعات الحقول (Field-Group LWW):**
   - مجموعة **الطابور** يفوز فيها الأعلى `qRev` (عدد تغييرات الطابور التي رآها الجهاز)، وعند التساوي الأحدث `qHlc`.
   - مجموعة **البيانات** يفوز فيها الأحدث `dHlc`.
2. **الحذف ناعم ويفوز دائماً** (`deleted = 1`).
3. **التنبيهات:** `ackAt` = أقدم قيمة غير فارغة (التنبيه المقروء يبقى مقروءاً).
4. **المرضى:** آخر كتابة تفوز، وعدد الزيارات = الأكبر.
5. **تكرار رقم الدور:** الأقدم إنشاءً يحتفظ بالرقم، والسجلات الأحدث يعيد ترقيمها **الجهاز الذي أنشأها فقط** → حتمي وبلا سباق بين الأجهزة.

### سيناريوهات عملية
| السيناريو | ما يحدث |
|---|---|
| السكرتير يعدّل ملاحظة المريض أوفلاين، والطبيب ينهي كشفه أونلاين | تُدمج المجموعتان: الملاحظة الجديدة + الحالة «مكتمل». لا يضيع أي تعديل. |
| جهاز ظل أوفلاين بنسخة «بالانتظار» قديمة ثم عاد | نسخته `qRev=1` مقابل `qRev=3` في السحابة → تبقى الحالة «مكتمل» ولا يعود المريض للطابور. |
| جهازا استقبال أضافا مراجعين أوفلاين وكلاهما أخذ الرقم 15 | الأقدم يبقى 15، والآخر يُعاد ترقيمه إلى 16 من جهازه، وتعرض الشاشة الرقم الجديد. |
| الطبيب ضغط «التالي» والسكرتير ضغط «استدعاء» لمريض آخر في نفس اللحظة | كلاهما يرفع `qRev`؛ الأحدث HLC يفوز للمريض نفسه، ويظهر مريض واحد فقط «عند الطبيب» (الأحدث نداءً) — والآخر يبقى ظاهراً ويمكن إعادة إدراجه. |
| ساعة أحد الأجهزة متأخرة 10 دقائق | HLC يتقدّم تلقائياً عند استلام تعديل أحدث (`hlcReceive`)، فلا يُهمل تعديله ولا يطغى. |

## 7. الأمان والصلاحيات
- **PIN لكل دور** (استقبال / طبيب / شاشة) مخزّن كتجزئة SHA-256 مع Salt، والجلسة لكل دور منفصلة داخل التبويب؛ زر «قفل» في كل شاشة.
- **تسجيل الدخول بالبريد الإلكتروني** (Supabase Auth) على مستوى الجهاز عند تفعيل السحابة، ثم PIN للدور.
- **RLS** يمنع أي عيادة من رؤية بيانات عيادة أخرى؛ الكتابة فقط عبر `sync_push` بعد التحقق من العضوية.
- **الخصوصية على التلفاز:** الاسم الكامل / الاسم الأول + أول حرف من اللقب / رقم الدور فقط.
- بيانات وضع التجربة لا تُرفع للسحابة أبداً.

## 8. PWA
- `vite-plugin-pwa` (Workbox): Precache لكل الملفات + الخطوط، `NetworkFirst` لقراءات Supabase.
- `manifest`: `display: fullscreen` مع `display_override`، أيقونات عادية و Maskable، واختصارات للشاشات الثلاث.
- Wake Lock لمنع إطفاء شاشة التلفاز، وطلب «لمسة تفعيل» واحدة للصوت (سياسة المتصفحات).

## 9. هيكلية المجلدات
```
iyadati/
├── index.html                 # RTL + meta للـ PWA وiOS
├── vite.config.ts             # React + Tailwind v4 + PWA (+ وضع ملف واحد للعرض)
├── .env.example               # مفاتيح Supabase (اختياري)
├── public/
│   ├── favicon.png · logo.png
│   └── icons/                 # 192 · 512 · maskable · apple-touch (من شعار عيادتي)
├── supabase/
│   └── schema.sql             # الجداول، RLS، الدمج، sync_push، Realtime
├── docs/
│   └── ARCHITECTURE.md        # هذا الملف
└── src/
    ├── main.tsx · App.tsx · index.css   # نقطة البدء، التوجيه، الهوية البصرية
    ├── lib/
    │   ├── types.ts           # نماذج البيانات
    │   ├── db.ts              # Dexie + writeRows (Outbox ذري)
    │   ├── hlc.ts · device.ts # الساعة المنطقية ومعرّف الجهاز
    │   ├── queue.ts           # كل عمليات الطابور
    │   ├── clinic.ts          # العيادة، PIN، الجلسات
    │   ├── demo.ts            # بيانات وضع التجربة
    │   ├── sound.ts           # النغمة (Web Audio) والنداء الصوتي
    │   └── format.ts          # التسميات العربية والخصوصية
    ├── sync/
    │   ├── bus.ts · cloud.ts · merge.ts · state.ts
    ├── hooks/
    │   ├── useData.ts         # useToday · useClinic · useOpenAlerts
    │   └── useUi.ts           # الثيم، التوجيه، الساعة، ملء الشاشة، Wake Lock
    ├── components/
    │   ├── ui.tsx             # الشعار، مؤشر الاتصال، الشارات، الأيقونات، Modal
    │   ├── Header.tsx · PinPad.tsx
    └── screens/
        ├── Home.tsx           # اختيار الدور + PIN + وضع التجربة
        ├── Reception.tsx      # لوحة الاستقبال
        ├── Doctor.tsx         # غرفة الطبيب
        ├── TvDisplay.tsx      # شاشة الانتظار
        ├── Settings.tsx       # الإعدادات ووضع التشغيل
        └── Showcase.tsx       # الشاشات الثلاث معاً للعرض أمام الأطباء
```

## 10. خارطة طريق مقترحة
- مزامنة عبر الشبكة المحلية بدون إنترنت (خادم صغير على حاسوب الاستقبال عبر WebSocket) للعيادات ذات الإنترنت الضعيف جداً.
- حجوزات مسبقة ورسائل SMS/واتساب «دورك بعد 3 مراجعين».
- تقارير يومية/شهرية (عدد المراجعين، الإيرادات، متوسط الانتظار) وتصدير Excel.
- عدة أطباء/غرف في نفس العيادة (حقل `roomId` في الزيارة وشاشة تلفاز موحّدة).
