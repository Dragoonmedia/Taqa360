-- Taqa 360: حفظ محاولات الدخول الغلط في الداتا بيز (بدل ذاكرة السيرفر)
-- جدول جديد بس. مابيلمسش ولا جدول موجود. آمن للتشغيل أكتر من مرة.
-- الكود شغال من غيره (بيرجع لذاكرة السيرفر)، فممكن يتشغل قبل النشر أو بعده.
-- الرجوع: DROP TABLE IF EXISTS login_attempts;

CREATE TABLE IF NOT EXISTS login_attempts (
  key_hash     text PRIMARY KEY,                    -- بصمة sha256 لـ (IP + اسم المستخدم)
  fail_count   integer NOT NULL DEFAULT 0,
  first_at     timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);
