/**
 * صفحة بيع أغراض البيت
 * الصفحة العامة:  رابط التطبيق
 * صفحة الإدارة:   رابط التطبيق + ?p=admin
 *
 * السطر الوحيد الذي تعدّله: كلمة سر الإدارة (8 خانات على الأقل).
 */
var ADMIN_PASSWORD = 'CHANGE-ME';

var HEADERS = ['الرقم', 'الصنف', 'الوصف', 'السعر قبل', 'السعر بعد', 'الحالة', 'الصور', 'تاريخ الإضافة'];
var STATUSES = { available: 'متاح', reserved: 'محجوز', sold: 'مباع', hidden: 'مخفي' };
var DEFAULTS = { title: 'أغراض بيتية للبيع', intro: '', whatsapp: '', currency: '₪' };

/* ---------- الصفحات ---------- */

function doGet(e) {
  var admin = e && e.parameter && e.parameter.p === 'admin';
  var settings = getSettings_();
  var page = HtmlService.createTemplateFromFile(admin ? 'Admin' : 'Index');
  if (!admin) {
    // منع إغلاق وسم script من داخل نص الصنف
    page.data = JSON.stringify({ settings: settings, items: publicItems_() }).replace(/</g, '\\u003c');
  }
  return page.evaluate()
    .setTitle(admin ? 'إدارة الأغراض' : settings.title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function publicItems_() {
  return readItems_()
    .filter(function (i) { return i.status !== 'hidden' && i.name && i.price > 0; })
    .sort(function (a, b) {
      return (a.status === 'sold') - (b.status === 'sold') || b.id - a.id;
    });
}

/* ---------- وظائف الإدارة (كلها تتحقق من كلمة السر) ---------- */

function adminLoad(password) {
  check_(password);
  return {
    settings: getSettings_(),
    items: readItems_().sort(function (a, b) { return b.id - a.id; }),
    url: ScriptApp.getService().getUrl(),
    sheetUrl: sheet_().getParent().getUrl()
  };
}

function adminSaveSettings(password, s) {
  check_(password);
  var phone = normalizePhone_(s.whatsapp);
  if (!phone) throw new Error('رقم الواتس غير صحيح. اكتبه مع مقدمة الدولة، مثل 970599123456');
  var clean = {
    title: text_(s.title, 80) || DEFAULTS.title,
    intro: text_(s.intro, 300),
    whatsapp: phone,
    currency: text_(s.currency, 10) || DEFAULTS.currency
  };
  PropertiesService.getScriptProperties().setProperty('settings', JSON.stringify(clean));
  return clean;
}

/** يستقبل صورة JPEG مصغّرة (base64) ويرجع رقم الملف في Drive */
function adminUploadPhoto(password, base64) {
  check_(password);
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', 'item-' + Date.now() + '.jpg');
  var file = folder_().createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    file.setTrashed(true);
    throw new Error('حساب جوجل هذا يمنع مشاركة الصور للعامة. استخدم حساب Gmail شخصي.');
  }
  return file.getId();
}

function adminSaveItem(password, item) {
  check_(password);
  var name = text_(item.name, 100);
  var price = toNumber_(item.price);
  var oldPrice = toNumber_(item.oldPrice);
  if (!name) throw new Error('اكتب اسم الصنف');
  if (!(price > 0)) throw new Error('اكتب سعر البيع');
  if (oldPrice && oldPrice <= price) throw new Error('السعر قبل الخصم لازم يكون أعلى من السعر بعد الخصم');
  var photos = (item.photos || []).filter(function (id) { return /^[\w-]{10,}$/.test(id); });
  var status = STATUSES[item.status] ? item.status : 'available';

  return withLock_(function () {
    var sh = sheet_();
    var row, id, created, removed = [];
    if (item.id) {
      row = findRow_(sh, item.id);
      id = Number(item.id);
      var before = sh.getRange(row, 1, 1, HEADERS.length).getValues()[0];
      created = before[7];
      removed = splitPhotos_(before[6]).filter(function (p) { return photos.indexOf(p) < 0; });
    } else {
      var props = PropertiesService.getScriptProperties();
      id = Number(props.getProperty('lastId') || 0) + 1;
      props.setProperty('lastId', String(id));
      row = sh.getLastRow() + 1;
      created = Utilities.formatDate(new Date(), 'Asia/Gaza', 'yyyy-MM-dd HH:mm');
    }
    sh.getRange(row, 1, 1, HEADERS.length)
      .setNumberFormat('@') // نص عادي، حتى لا يتحول أي نص إلى معادلة
      .setValues([[String(id), name, text_(item.description, 600), oldPrice ? String(oldPrice) : '',
        String(price), STATUSES[status], photos.join(','), String(created)]]);
    trash_(removed);
    return true;
  });
}

function adminSetStatus(password, id, status) {
  check_(password);
  if (!STATUSES[status]) throw new Error('حالة غير معروفة');
  return withLock_(function () {
    var sh = sheet_();
    sh.getRange(findRow_(sh, id), 6).setValue(STATUSES[status]);
    return true;
  });
}

function adminDeleteItem(password, id) {
  check_(password);
  return withLock_(function () {
    var sh = sheet_();
    var row = findRow_(sh, id);
    var photos = splitPhotos_(sh.getRange(row, 7).getValue());
    sh.deleteRow(row);
    trash_(photos);
    return true;
  });
}

/* ---------- أدوات داخلية ---------- */

function check_(password) {
  if (ADMIN_PASSWORD === 'CHANGE-ME' || ADMIN_PASSWORD.length < 8) {
    throw new Error('غيّر ADMIN_PASSWORD في ملف Code.gs (8 خانات على الأقل) ثم انشر إصدارًا جديدًا');
  }
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('fails') || 0);
  if (fails >= 20) throw new Error('محاولات كثيرة خاطئة. جرّب بعد 10 دقائق');
  if (password !== ADMIN_PASSWORD) {
    cache.put('fails', String(fails + 1), 600);
    throw new Error('كلمة السر غير صحيحة');
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function getSettings_() {
  var saved = JSON.parse(PropertiesService.getScriptProperties().getProperty('settings') || '{}');
  var out = {};
  Object.keys(DEFAULTS).forEach(function (k) { out[k] = saved[k] === undefined ? DEFAULTS[k] : saved[k]; });
  return out;
}

/** ينشئ الجدول تلقائيًا أول مرة */
function sheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('sheetId');
  if (id) return SpreadsheetApp.openById(id).getSheets()[0];
  var sh = SpreadsheetApp.create('أغراض البيت للبيع').getSheets()[0];
  sh.setRightToLeft(true);
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  props.setProperty('sheetId', sh.getParent().getId());
  return sh;
}

function folder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folderId');
  if (id) return DriveApp.getFolderById(id);
  var folder = DriveApp.createFolder('صور أغراض البيت للبيع');
  props.setProperty('folderId', folder.getId());
  return folder;
}

function readItems_() {
  // زائر الصفحة العامة لا ينشئ جدولًا قبل أن يدخل صاحبها إلى الإدارة
  if (!PropertiesService.getScriptProperties().getProperty('sheetId')) return [];
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues()
    .filter(function (r) { return r[0] !== ''; })
    .map(function (r) {
      return {
        id: Number(r[0]),
        name: String(r[1]),
        description: String(r[2]),
        oldPrice: toNumber_(r[3]),
        price: toNumber_(r[4]),
        status: statusKey_(r[5]),
        photos: splitPhotos_(r[6])
      };
    });
}

function statusKey_(label) {
  var key = Object.keys(STATUSES).filter(function (k) { return STATUSES[k] === String(label).trim(); })[0];
  return key || 'available';
}

function findRow_(sh, id) {
  var last = sh.getLastRow();
  var ids = last < 2 ? [] : sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (Number(ids[i][0]) === Number(id)) return i + 2;
  throw new Error('الصنف غير موجود، حدّث الصفحة');
}

function splitPhotos_(value) {
  return String(value || '').split(',').map(function (s) { return s.trim(); }).filter(String);
}

function trash_(ids) {
  ids.forEach(function (id) {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (err) { /* محذوف مسبقًا */ }
  });
}

function text_(value, max) {
  return String(value === undefined || value === null ? '' : value).trim().slice(0, max);
}

function latinDigits_(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x0660; })
    .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x06F0; });
}

function toNumber_(value) {
  var n = Number(latinDigits_(value).replace(/٫/g, '.').replace(/[,٬\s]/g, ''));
  return isFinite(n) && n > 0 ? n : 0;
}

/** 0599123456 تصبح 970599123456 */
function normalizePhone_(value) {
  var d = latinDigits_(value).replace(/\D/g, '').replace(/^00/, '');
  if (/^05\d{8}$/.test(d)) d = '970' + d.slice(1);
  return /^[1-9]\d{9,14}$/.test(d) ? d : '';
}
