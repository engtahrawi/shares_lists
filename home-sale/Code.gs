/**
 * صفحة بيع أغراض البيت
 * الصفحة العامة:  رابط التطبيق
 * صفحة الإدارة:   رابط التطبيق + ?p=admin
 *
 * السطر الوحيد الذي تعدّله: كلمة سر الإدارة (8 خانات على الأقل).
 */
var ADMIN_PASSWORD = 'CHANGE-ME';

var STATUSES = ['available', 'reserved', 'sold', 'hidden'];
var MAX_PHOTOS = 20;
var MAX_BANNER = 10;
var PHOTO_ID = /^[\w-]{10,}$/;
var DEFAULTS = { brand: 'أغراض دارنا', title: 'أغراض دارنا للبيع', intro: 'هيك كانت الدار. وهاي الأغراض المعروضة للبيع مع أسعارها.', area: '', whatsapp: '', currency: '₪' };

/* ---------- الصفحات ---------- */

function doGet(e) {
  var admin = e && e.parameter && e.parameter.p === 'admin';
  var settings = getSettings_();
  var page = HtmlService.createTemplateFromFile(admin ? 'Admin' : 'Index');
  if (!admin) {
    // منع إغلاق وسم script من داخل نص الصنف
    page.data = JSON.stringify({ settings: settings, banner: getBanner_(), items: publicItems_() }).replace(/</g, '\\u003c');
  }
  return page.evaluate()
    .setTitle(admin ? 'إدارة الأغراض' : settings.title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function publicItems_() {
  return readItems_()
    .filter(function (i) { return i.status !== 'hidden' && i.name && i.price > 0; })
    .sort(function (a, b) {
      return (a.status === 'sold') - (b.status === 'sold'); // المباع آخر الصفحة، والباقي بترتيب الإدارة
    });
}

/* ---------- وظائف الإدارة (كلها تتحقق من كلمة السر) ---------- */

function adminLoad(password) {
  check_(password);
  return {
    settings: getSettings_(),
    banner: getBanner_(),
    items: readItems_(),
    url: ScriptApp.getService().getUrl()
  };
}

function adminSaveSettings(password, s) {
  check_(password);
  var phone = normalizePhone_(s.whatsapp);
  if (!phone) throw new Error('رقم الواتس غير صحيح. اكتبه مع مقدمة الدولة، مثل 970599123456');
  var clean = {
    brand: text_(s.brand, 40) || DEFAULTS.brand,
    title: text_(s.title, 80) || DEFAULTS.title,
    intro: text_(s.intro, 300),
    area: text_(s.area, 100),
    whatsapp: phone,
    currency: text_(s.currency, 10) || DEFAULTS.currency
  };
  props_().setProperty('settings', JSON.stringify(clean));
  return clean;
}

/** يحفظ صور البانر القلّاب بترتيبها */
function adminSaveBanner(password, ids) {
  check_(password);
  var clean = (ids || []).filter(function (id) { return PHOTO_ID.test(id); });
  if (clean.length > MAX_BANNER) throw new Error('الحد الأقصى ' + MAX_BANNER + ' صور للبانر');
  return withLock_(function () {
    var removed = getBanner_().filter(function (id) { return clean.indexOf(id) < 0; });
    props_().setProperty('banner', JSON.stringify(clean));
    trash_(removed);
    return clean;
  });
}

/** يحفظ ترتيب عرض الأصناف (أرقام الأصناف بالترتيب المطلوب) */
function adminSaveOrder(password, ids) {
  check_(password);
  return withLock_(function () {
    var known = readItems_().map(function (i) { return i.id; });
    var clean = (ids || []).map(Number).filter(function (id, i, all) {
      return known.indexOf(id) >= 0 && all.indexOf(id) === i;
    });
    props_().setProperty('order', JSON.stringify(clean));
    return true;
  });
}

/** يستقبل صورة JPEG مصغّرة (base64) ويرجع رقم الملف في Drive */
function adminUploadPhoto(password, base64) {
  check_(password);
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', 'item-' + Date.now() + '.jpg');
  var id = Drive.Files.create({ name: blob.getName(), mimeType: 'image/jpeg', parents: [folderId_()] }, blob, { fields: 'id' }).id;
  try {
    Drive.Permissions.create({ role: 'reader', type: 'anyone' }, id);
  } catch (err) {
    trash_([id]);
    throw new Error('تعذّرت مشاركة الصورة للعامة. إذا كان الحساب تابعًا لمؤسسة، استخدم حساب Gmail شخصي.');
  }
  return id;
}

function adminSaveItem(password, item) {
  check_(password);
  var name = text_(item.name, 100);
  var price = toNumber_(item.price);
  var oldPrice = toNumber_(item.oldPrice);
  if (!name) throw new Error('اكتب اسم الصنف');
  if (!(price > 0)) throw new Error('اكتب سعر البيع');
  if (oldPrice && oldPrice <= price) throw new Error('السعر قبل الخصم لازم يكون أعلى من السعر بعد الخصم');
  var photos = (item.photos || []).filter(function (id) { return PHOTO_ID.test(id); });
  if (photos.length > MAX_PHOTOS) throw new Error('الحد الأقصى ' + MAX_PHOTOS + ' صورة لكل صنف');

  return withLock_(function () {
    var before = item.id ? getItem_(item.id) : null;
    putItem_({
      id: before ? before.id : nextId_(),
      name: name,
      description: text_(item.description, 600),
      oldPrice: oldPrice,
      price: price,
      status: STATUSES.indexOf(item.status) >= 0 ? item.status : 'available',
      photos: photos
    });
    if (before) trash_(before.photos.filter(function (p) { return photos.indexOf(p) < 0; }));
    return true;
  });
}

function adminSetStatus(password, id, status) {
  check_(password);
  if (STATUSES.indexOf(status) < 0) throw new Error('حالة غير معروفة');
  return withLock_(function () {
    var item = getItem_(id);
    item.status = status;
    putItem_(item);
    return true;
  });
}

function adminDeleteItem(password, id) {
  check_(password);
  return withLock_(function () {
    var item = getItem_(id);
    props_().deleteProperty('item:' + item.id);
    trash_(item.photos);
    return true;
  });
}

/* ---------- حركة الزوار ---------- */
/*
 * الرموز: s شاف الصنف، p فتح صوره، o ضغط اطلب (وبعدها رقم الصنف)،
 * w راسلنا واتساب، g شوف الأغراض، c تواصل، b قلّب البانر، v زيارة.
 * stats:اليوم لكل يوم (31 يومًا)، stats:all للمجموع، visits لآخر الزيارات.
 */
var EVENT = /^(?:[wgcb]|[spo](\d{1,6}))$/;
var MAX_TRACK_PER_HOUR = 500; // حتى لا يستهلك أحد حصة جوجل اليومية ويتعطل الموقع

/** الوظيفة الوحيدة المفتوحة للزوار. لا ترجع أي بيانات */
function track(visitId, device, keys) {
  if (!/^[a-z0-9]{10}$/.test(visitId) || !Array.isArray(keys)) return;
  var now = new Date();
  var cache = CacheService.getScriptCache();
  var slot = 'track:' + Math.floor(now.getTime() / 3600000);
  var used = Number(cache.get(slot) || 0);
  if (used >= MAX_TRACK_PER_HOUR) return;
  cache.put(slot, String(used + 1), 3600);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    var all = props_().getProperties();
    var today = 'stats:' + day_(now);
    var visits = JSON.parse(all.visits || '[]');
    var visit = visits.filter(function (v) { return v.i === visitId; })[0];
    var fresh = [];
    if (!visit) {
      visit = { i: visitId, t: Math.floor(now.getTime() / 1000), d: device === 'm' ? 'm' : 'd', a: [] };
      visits.unshift(visit);
      fresh.push('v');
    }
    keys.slice(0, 200).forEach(function (key) {
      var m = EVENT.exec(key);
      if (!m || (m[1] && !all['item:' + m[1]]) || fresh.indexOf(key) >= 0 || visit.a.indexOf(key) >= 0) return;
      fresh.push(key);
      if (key.charAt(0) !== 's' && visit.a.length < 40) visit.a.push(key);
    });
    if (!fresh.length) return;
    while (visits.length > 60 || JSON.stringify(visits).length > 8000) visits.pop();
    var out = { visits: JSON.stringify(visits) };
    [today, 'stats:all'].forEach(function (name) {
      var sums = JSON.parse(all[name] || '{}');
      fresh.forEach(function (key) { sums[key] = (sums[key] || 0) + 1; });
      var text = JSON.stringify(sums);
      if (text.length < 8800) out[name] = text;
    });
    props_().setProperties(out);
    if (!all[today]) {
      var oldest = 'stats:' + day_(new Date(now.getTime() - 31 * 86400000));
      Object.keys(all).forEach(function (k) {
        if (/^stats:\d/.test(k) && k < oldest) props_().deleteProperty(k);
      });
    }
  } finally {
    lock.releaseLock();
  }
}

function adminStats(password) {
  check_(password);
  var all = props_().getProperties();
  var now = Date.now();
  var sum = function (days) {
    var from = 'stats:' + day_(new Date(now - (days - 1) * 86400000)), out = {};
    Object.keys(all).forEach(function (k) {
      if (!/^stats:\d/.test(k) || k < from) return;
      var one = JSON.parse(all[k]);
      Object.keys(one).forEach(function (key) { out[key] = (out[key] || 0) + one[key]; });
    });
    return out;
  };
  return { today: sum(1), week: sum(7), month: sum(30), all: JSON.parse(all['stats:all'] || '{}'), visits: JSON.parse(all.visits || '[]') };
}

function day_(date) { return Utilities.formatDate(date, 'Asia/Hebron', 'yyyy-MM-dd'); }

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
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function getSettings_() {
  var saved = JSON.parse(props_().getProperty('settings') || '{}');
  var out = {};
  Object.keys(DEFAULTS).forEach(function (k) { out[k] = saved[k] === undefined ? DEFAULTS[k] : saved[k]; });
  return out;
}

function getBanner_() { return JSON.parse(props_().getProperty('banner') || '[]'); }

/* الأصناف محفوظة داخل المشروع نفسه (Script Properties)، كل صنف في خانة مستقلة */
function props_() { return PropertiesService.getScriptProperties(); }

/** الأصناف بترتيب الإدارة. الصنف الجديد الذي لم يُرتَّب بعد يظهر في الأول */
function readItems_() {
  var all = props_().getProperties();
  var order = JSON.parse(all.order || '[]');
  return Object.keys(all)
    .filter(function (k) { return k.indexOf('item:') === 0; })
    .map(function (k) { return JSON.parse(all[k]); })
    .sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id) || b.id - a.id; });
}

function getItem_(id) {
  var saved = props_().getProperty('item:' + Number(id));
  if (!saved) throw new Error('الصنف غير موجود، حدّث الصفحة');
  return JSON.parse(saved);
}

function putItem_(item) { props_().setProperty('item:' + item.id, JSON.stringify(item)); }

function nextId_() {
  var id = Number(props_().getProperty('lastId') || 0) + 1;
  props_().setProperty('lastId', String(id));
  return id;
}

/** ينشئ مجلد الصور تلقائيًا أول مرة */
function folderId_() {
  var id = props_().getProperty('folderId');
  if (id) return id;
  id = Drive.Files.create({ name: 'صور أغراض البيت للبيع', mimeType: 'application/vnd.google-apps.folder' }, null, { fields: 'id' }).id;
  props_().setProperty('folderId', id);
  return id;
}

function trash_(ids) {
  ids.forEach(function (id) {
    try { Drive.Files.update({ trashed: true }, id); } catch (err) { /* محذوف مسبقًا */ }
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
