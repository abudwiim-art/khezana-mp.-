# مخطط البيانات والصلاحيات

قاعدة البيانات جدول Google واحد يملكه مدير النظام، فيه 16 ورقة. الصف الأول مفاتيح الأعمدة (بالإنجليزية، ثابتة)، وكل الخلايا نص (`@`) لمنع تحويل التواريخ والأرقام، وكل قيمة تبدأ بـ `= + - @` تُحفظ بعلامة `'` لمنع حقن الصيغ.

| الورقة | المفتاح | الأعمدة | من يكتب |
|---|---|---|---|
| الإعدادات `settings` | key | key, value, note | مدير النظام (والإعدادات المسموحة من الواجهة) |
| المستخدمون `users` | email | email, name, role (admin/supervisor/teacher), classes (`*` أو قائمة), active, created_at, updated_at | مدير النظام |
| الفصول `classrooms` | id | id, name, sort, active, key_hint (أول 4 أحرف فقط), key_rotated_at | setup / مدير النظام |
| الطلاب `students` | id | id, class_id, roll, name, active, batch, created_at, updated_at | الاستيراد |
| أوقات الحصص `periods` | period | period, start, end, source | مدير النظام |
| الجدول `timetable` | class_id+day+period+code | class_id, day, period, subject, teacher, code, source | الاستيراد |
| فئات السلوك `categories` | id | id, label, kind (positive/followup/urgent), active, sort, status | مدير النظام |
| السلوك `behavior` | id | id, client_id, created_at, updated_at, date, period, class_id, subject, student_id, category_id, category, kind, priority, status, description, action_taken, recorded_by, recorded_by_name, supervisor_notes, owner_email, owner_name, review_date, outcome, improvement, clarification_q, clarification_a, corrected, updated_by | المعلم (إنشاء/تصحيح قبل المعالجة)، المشرف |
| سجل السلوك `behavior_log` | id | id, record_id, at, by_email, by_name, type, from, to, note | الخادم فقط |
| الحضور `attendance` | key = date\|period\|student_id | key, date, period, class_id, student_id, status (present/absent/late/excused), by_email, at, created_at, created_by, edits, prev_status | المعلم لفصله |
| التحضير `plans` | id | id, client_id, created_at, updated_at, teacher_email, teacher_name, class_id, subject, date, period, objective, opening, assessment, attachment, status (sent/seen/approved/needs_revision), review_note, reviewed_by, reviewed_at, seen_at | المعلم، المشرف (المراجعة) |
| الأنشطة `activities` | id | id, created_at, by_email, by_name, type, title, body, options, correct, answer, duration, show_results | المشرف/المعلم لفصله |
| جلسات الشاشات `sessions` | id | id, activity_id, class_id, status (sent/received/started/completed/stopped/replaced), sent_at, received_at, started_at, ends_at, completed_at, result, show_results, by_name, updated_at | الخادم |
| الإعلانات `announcements` | id | id, created_at, by_name, text, targets, expires_at, kind | المشرف/المعلم لفصله |
| الوارد `notifications` | id (+dedupe فريد) | id, at, audience (`sup` أو بريد معلم), type, class_id, title, body, ref, dedupe, read, email_to, email_status (sent/failed/skipped), email_error | الخادم |
| سجل الاطلاع `audit` | — | at, email, action, target, detail | الخادم فقط |

## ما لا يُحفظ في الجدول
- **مفاتيح الشاشات**: في خصائص السكربت `dkey_<class>` فقط. الجدول يحفظ أول 4 أحرف وتاريخ التجديد.
- إصدار حالة كل شاشة `ver_<class>` ونبضة الاتصال `seen_<class>`: في الذاكرة المؤقتة وخصائص السكربت.

## مصفوفة الصلاحيات (تُفرض على الخادم في `api()` ثم داخل كل دالة)

| العملية | مدير النظام | المشرف | المعلم | الشاشة |
|---|---|---|---|---|
| لوحة القيادة، ملخص السلوك والحضور الاسمي | ✓ | ✓ | ✗ | ✗ |
| رصد سلوك / حضور / تحضير | كل الفصول | كل الفصول | فصوله فقط | ✗ |
| رؤية سجلات السلوك | الكل | الكل | ما رصده هو | ✗ |
| ملاحظات المشرف الخاصة | ✓ | ✓ | ✗ (تُحذف من الاستجابة) | ✗ |
| تغيير الحالة، إسناد المتابعة، الإغلاق | ✓ | ✓ | ✗ | ✗ |
| تصحيح الرصد | ✓ | ✓ | رصده قبل بدء المعالجة، بسبب مكتوب | ✗ |
| مراجعة التحضير واعتماده | ✓ | ✓ | ✗ | ✗ |
| إرسال نشاط/إعلان والتحكم به | ✓ | ✓ | فصوله فقط | ✗ |
| المستخدمون، الإعدادات، روابط الشاشات | ✓ | ✗ | ✗ | ✗ |
| حالة الشاشة (بلا بيانات طلاب) والتفاعل مع النشاط | — | — | — | بمفتاح فصلها فقط |
| الإعداد، الاستيراد، الأرشفة والحذف | من قائمة «المركز» في الجدول (للمالك) | ✗ | ✗ | ✗ |

## الانتقال لاحقًا إلى Firebase
كل الوصول إلى البيانات يمر عبر `Data.gs`: `rows_(name)`، `find_(name, key, value)`، `append_(name, rows)`، `update_(name, row, patch)`، `withLock_(fn)`. يكفي إعادة كتابة هذه الدوال على Firestore (مجموعة لكل ورقة، المعرّف مفتاح المستند، `dedupe` و`key` للحضور معرّفات مستندات لمنع التكرار، المعاملات بدل القفل) دون تغيير منطق الوحدات. الهوية تنتقل من `Session.getActiveUser` إلى Firebase Auth مع قيد النطاق نفسه.
