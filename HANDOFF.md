# نقل برنامج إنجاز موتورز إلى Firebase: نقطة التوقف

## الموجود في الـ repo
| الملف | وظيفته |
|---|---|
| `index.html` + `manifest.webmanifest` + `sw.js` + الأيقونات | صفحة فتح البرنامج القديم (claude.ai artifact) بأيقونة إنجاز موتورز |
| `app/index.html` | البرنامج كامل على Firebase (مبني من صفحة الـ artifact) |
| `app/fb-shim.js` | بيدي البرنامج نفس واجهة `claude.use("db"/"user"/"assets"/"downloads")`، وهو شغال على Firestore والدخول بحساب Google. ملفات الفواتير متخزنة في Firestore (مجموعة `blobs`، مقسمة لأجزاء base64) |
| `app/firebase-config.js` | **فاضي — لازم يتحط فيه firebaseConfig بتاع المشروع** |
| `firestore.rules` | قواعد الحماية، بنفس صلاحيات النسخة القديمة |
| `build-app.py` | كان بيبني `app/index.html` من صفحة الـ artifact. **ما تستخدموش تاني:** `app/index.html` اتعدّل مباشرة بعد النقل (التسجيل بقى «مصروف» و«عهدة» بس، وبنود عمولات وسمسرة ومبادرات وإصلاحات وصيانة جوه قائمة بنود المصروف)، وإعادة البناء هتمسح التعديلات دي |
| `backup/` | سكريبت Google Apps Script (على حساب إنجاز): نسخة احتياطية على Drive كل يوم 5 الصبح، وإيميل للمراجِع والمعتمِد كل ربع ساعة بالحركات الجديدة، وملخص يومي 8 الصبح بالحركات المستنية وأرصدة العهد |

## الصلاحيات
- `config/access` = `{owner, admins[]}` بالإيميلات.
- أول من يسجّل دخول هو اللي يفعّل نفسه كمالك.
- `user.id()` = الإيميل بحروف صغيرة.

## أدوات المالك (`app/tools.html`)
- **إدارة المديرين:** `config/access.admins`.
- **نقل البيانات:** من ملف `ingaz-data-export.json`. الملف ده **مش في الـ repo** لأن الـ repo عام، والمالك معاه نسخة منه. أداة النقل:
  - بتبدّل معرّفات المستخدمين القديمة (`u_…`) بالإيميلات.
  - بتكتب البيانات على دفعات.
  - بتراجع كل مستند، وبتطلع إجمالي المدين والدائن.
- **نسخة احتياطية على Google Drive** (`app/backup.js`):
  - بتستخدم صلاحية `drive.file`.
  - بتحفظ ملف JSON كامل وملف Excel في فولدر «إنجاز موتورز - نسخ احتياطية».
  - بيظهر تذكير يومي للمالك.

## الخطوات الجاية
1. تحط `firebaseConfig` في `app/firebase-config.js`، وبعدين push.
2. المستخدم:
   - يفعّل Google sign-in.
   - يضيف الدومين `elmagdcontractinginfo-boop.github.io` في Authorized domains.
   - ينشئ Firestore (production).
   - يلزق `firestore.rules` في تبويب Rules.
   - يفعّل GitHub Pages: الفرع main، والفولدر root.
3. مدير الحسابات يدخل الأول على `/app/` ويفعّل نفسه كمالك.
4. نقل البيانات من الـ artifact:
   - الرابط: https://claude.ai/artifact/Jef5QTQr1nx41wrXWGSp34
   - التصدير بـ ArtifactData.
   - استبدال معرّفات المستخدمين القديمة بالإيميلات: في `config/roles.users`، و`members`، و`entries/<uid>`، و`approvals` (المفتاح فيه `uid_entryId`)، وحقول `uid` و`by`.
   - استيراد البيانات بأداة استيراد في البرنامج (لسه هتتعمل) بإذن المالك.
   - مراجعة الأرصدة.
5. شاشة لإضافة المديرين (`admins`) من جوه البرنامج.
6. نسخة احتياطية يومية على Google Drive.


## الرابط
البرنامج منشور على Firebase Hosting: https://injaz-motors.web.app (محتوى مجلد app/ + الأيقونات في الجذر). روابط GitHub Pages بتحوّل عليه تلقائيًا.
