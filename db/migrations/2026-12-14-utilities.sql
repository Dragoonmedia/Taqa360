-- Taqa 360 — المرحلة الأولى: المناطق والصلاحيات وقسم المرافق
-- آمن للتشغيل أكتر من مرة (IF NOT EXISTS). مفيش حذف لأي بيانات قديمة.

BEGIN;

-- ── صلاحيات المستخدم: الأقسام والمناطق والقوائم المخفية ──
-- NULL = يشوف كل حاجة (المستخدمين الحاليين يفضلوا زي ما هم)
ALTER TABLE users ADD COLUMN IF NOT EXISTS sections     text;  -- JSON: ["fleet","utilities"]
ALTER TABLE users ADD COLUMN IF NOT EXISTS area_ids     text;  -- JSON: [1,5,9]  (المنطقة وكل اللي تحتها)
ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_pages text;  -- JSON: ["fleet.fuel","utilities.import"]

-- ── شجرة المناطق: رئيسية ← فرعية ← مدينة/موقع ──
CREATE TABLE IF NOT EXISTS areas (
  id          serial PRIMARY KEY,
  tenant_id   text DEFAULT 'master',
  parent_id   integer REFERENCES areas(id) ON DELETE RESTRICT,
  name        text NOT NULL,
  level       text NOT NULL DEFAULT 'main',   -- main | sub | city
  sort_order  integer DEFAULT 0,
  is_active   integer DEFAULT 1,
  created_at  timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS areas_parent_idx ON areas(parent_id);

-- ── المواقع (مقر / محطة / مخزن / ورشة ...) ──
CREATE TABLE IF NOT EXISTS sites (
  id          serial PRIMARY KEY,
  tenant_id   text DEFAULT 'master',
  area_id     integer REFERENCES areas(id) ON DELETE RESTRICT,
  name        text NOT NULL,
  site_type   text DEFAULT 'مقر',
  address     text,
  aliases     text,          -- أسماء تانية للموقع في ملفات الإكسل (مفصولة بـ |)
  notes       text,
  is_active   integer DEFAULT 1,
  import_batch_id integer,
  created_at  timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sites_area_idx ON sites(area_id);

-- ── العدادات (عدد مختلف لكل موقع) ──
CREATE TABLE IF NOT EXISTS meters (
  id            serial PRIMARY KEY,
  tenant_id     text DEFAULT 'master',
  site_id       integer NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  meter_type    text NOT NULL,              -- electricity | water | gas | internet | phone | other
  meter_number  text,
  account_number text,
  billing_type  text DEFAULT 'postpaid',    -- prepaid | postpaid | claim (مطالبة)
  provider      text,
  notes         text,
  is_active     integer DEFAULT 1,
  import_batch_id integer,
  created_at    timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meters_site_idx ON meters(site_id);

-- ── مراكز التكلفة ──
CREATE TABLE IF NOT EXISTS cost_centers (
  id          serial PRIMARY KEY,
  tenant_id   text DEFAULT 'master',
  code        text,
  name        text NOT NULL,
  area_id     integer REFERENCES areas(id) ON DELETE SET NULL,
  notes       text,
  is_active   integer DEFAULT 1,
  created_at  timestamp DEFAULT now()
);

-- ── النقدية المحمّلة على كل مركز (يدوي، أكتر من مبلغ) ──
CREATE TABLE IF NOT EXISTS cash_funds (
  id              serial PRIMARY KEY,
  tenant_id       text DEFAULT 'master',
  cost_center_id  integer NOT NULL REFERENCES cost_centers(id) ON DELETE RESTRICT,
  fund_date       date,
  amount          numeric(14,2) NOT NULL,
  reference       text,
  notes           text,
  created_by      text,
  created_at      timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cash_funds_cc_idx ON cash_funds(cost_center_id);

-- ── الاستعاضات (كل استعاضة على مركز تكلفة واحد) ──
CREATE TABLE IF NOT EXISTS reconciliations (
  id              serial PRIMARY KEY,
  tenant_id       text DEFAULT 'master',
  cost_center_id  integer NOT NULL REFERENCES cost_centers(id) ON DELETE RESTRICT,
  recon_no        text,
  period_from     date,
  period_to       date,
  branch          text,
  cash_on_hand    numeric(14,2),            -- يدوي (أو من مجموع نقدية المركز)
  status          text DEFAULT 'open',      -- open | submitted | reimbursed
  reimbursed_at   date,
  notes           text,
  import_batch_id integer,
  created_by      text,
  created_at      timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recon_cc_idx ON reconciliations(cost_center_id);

-- ── بنود المصروفات (بنود الاستعاضة + تقرير الكوثر + مصروف مباشر) ──
CREATE TABLE IF NOT EXISTS expenses (
  id                serial PRIMARY KEY,
  tenant_id         text DEFAULT 'master',
  source            text DEFAULT 'petty_cash',  -- petty_cash | alkawthar | direct
  reconciliation_id integer REFERENCES reconciliations(id) ON DELETE CASCADE,
  cost_center_id    integer REFERENCES cost_centers(id) ON DELETE SET NULL,
  site_id           integer REFERENCES sites(id) ON DELETE SET NULL,
  area_id           integer REFERENCES areas(id) ON DELETE SET NULL,
  meter_id          integer REFERENCES meters(id) ON DELETE SET NULL,
  expense_date      date,
  expense_type      text,
  description       text,
  vendor            text,
  invoice_no        text,
  gross_amount      numeric(14,2) DEFAULT 0,   -- أجمالي التكلفة / التكلفة الفعلية
  tax_rate          numeric(6,3),              -- نسبة خصم الضريبة (يدوي)
  tax_amount        numeric(14,2) DEFAULT 0,   -- خصم الضريبة
  markup_amount     numeric(14,2) DEFAULT 0,   -- الزيادة (الكوثر) يدوي
  vat_amount        numeric(14,2) DEFAULT 0,   -- ضريبة القيمة المضافة (الكوثر) يدوي
  net_amount        numeric(14,2) DEFAULT 0,   -- = الإجمالي - خصم الضريبة + الزيادة + القيمة المضافة
  drive_link        text,
  notes             text,
  import_batch_id   integer,
  is_deleted        integer DEFAULT 0,
  created_by        text,
  created_at        timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_recon_idx ON expenses(reconciliation_id);
CREATE INDEX IF NOT EXISTS expenses_date_idx  ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS expenses_site_idx  ON expenses(site_id);

-- ── قوائم الاختيار (أنواع المصروفات ...) ──
CREATE TABLE IF NOT EXISTS utility_lookups (
  id          serial PRIMARY KEY,
  tenant_id   text DEFAULT 'master',
  kind        text NOT NULL,           -- expense_type | site_type
  value       text NOT NULL,
  sort_order  integer DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS utility_lookups_uq ON utility_lookups(tenant_id, kind, value);

-- ── مرفقات (صور الفواتير على Neon Object Storage، هنا بس المرجع) ──
CREATE TABLE IF NOT EXISTS attachments (
  id           serial PRIMARY KEY,
  tenant_id    text DEFAULT 'master',
  entity_type  text NOT NULL,          -- expense | reconciliation | site | meter
  entity_id    integer NOT NULL,
  object_key   text NOT NULL,
  file_name    text,
  mime_type    text,
  size_bytes   integer DEFAULT 0,
  uploaded_by  text,
  created_at   timestamp DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_entity_idx ON attachments(entity_type, entity_id);

-- ── سجل الاستيراد (عشان التراجع عن رفعة كاملة) ──
CREATE TABLE IF NOT EXISTS import_batches (
  id          serial PRIMARY KEY,
  tenant_id   text DEFAULT 'master',
  kind        text NOT NULL,           -- petty_cash | alkawthar | sites
  file_name   text,
  file_hash   text,
  rows_count  integer DEFAULT 0,
  summary     text,
  created_by  text,
  created_at  timestamp DEFAULT now(),
  undone_at   timestamp
);
CREATE INDEX IF NOT EXISTS import_batches_hash_idx ON import_batches(tenant_id, file_hash);

-- أنواع المصروفات المبدئية (من ملفات الاستعاضة)
INSERT INTO utility_lookups (tenant_id, kind, value, sort_order) VALUES
 ('master','expense_type','الكهرباء',1),('master','expense_type','المياة',2),('master','expense_type','الغاز',3),
 ('master','expense_type','الانترنت الارضي',4),('master','expense_type','الهاتف الارضي',5),
 ('master','expense_type','صيانة مبانى',6),('master','expense_type','مصاريف بوفيه',7),('master','expense_type','اكراميات',8),
 ('master','expense_type','بدل انتقال',9),('master','expense_type','رسوم نظافة',10),('master','expense_type','نظافة',11),
 ('master','expense_type','مرتبات غفرة',12),('master','expense_type','مصنعية',13),('master','expense_type','مصاريف اخرى',99)
ON CONFLICT DO NOTHING;

COMMIT;
