#!/bin/bash
# إعداد النشر التلقائي، مرة واحدة على الماك. لا يرسل شيئًا لأحد:
# يجهّز سرًا واحدًا وينسخه للحافظة، وأنت تلصقه في إعدادات GitHub.
set -euo pipefail
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
chmod 700 "$WORK"
# مجلد npm مؤقت، لأن المجلد الأصلي على بعض الأجهزة مملوك لـ root ويوقف التنزيل
export npm_config_cache="$WORK/npm" npm_config_update_notifier=false

if ! command -v npx >/dev/null || [ "$(node -p 'parseInt(process.versions.node)')" -lt 20 ]; then
  echo "تنزيل Node بشكل مؤقت..."
  case "$(uname -m)" in arm64) A=arm64 ;; *) A=x64 ;; esac
  B=https://nodejs.org/dist/latest-v22.x
  curl -fsSL "$B/SHASUMS256.txt" -o "$WORK/sums"
  F="$(grep -o "node-v[0-9.]*-darwin-$A.tar.gz" "$WORK/sums" | head -1)"
  curl -fL# "$B/$F" -o "$WORK/$F"
  (cd "$WORK" && grep " $F\$" sums | shasum -a 256 -c - >/dev/null)
  tar -xzf "$WORK/$F" -C "$WORK"
  export PATH="$WORK/${F%.tar.gz}/bin:$PATH"
fi

echo
echo "1) في الصفحة التي ستفتح، شغّل Google Apps Script API (On)."
echo "   استخدم نفس حساب جوجل صاحب الموقع."
open "https://script.google.com/home/usersettings"
read -r -p "بعد التشغيل اضغط Enter: " _

echo
read -r -p "2) الصق رابط الموقع الذي ينتهي بـ /exec : " WEB
read -r -p "3) الصق رابط صفحة الكود (محرر Apps Script): " EDITOR_URL
DEPLOYMENT="$(printf %s "$WEB" | sed -nE 's#.*/s/([A-Za-z0-9_-]+)/exec.*#\1#p')"
SCRIPT="$(printf %s "$EDITOR_URL" | sed -nE 's#.*/(projects|d)/([A-Za-z0-9_-]{20,}).*#\2#p')"
[ -n "$DEPLOYMENT" ] || { echo "رابط الموقع غير صحيح. شغّل الأمر من جديد."; exit 1; }
[ -n "$SCRIPT" ] || { echo "رابط صفحة الكود غير صحيح. شغّل الأمر من جديد."; exit 1; }
read -r -s -p "4) كلمة سر الإدارة (لن تظهر أثناء الكتابة): " PASSWORD
echo
[ "${#PASSWORD}" -ge 8 ] || { echo "كلمة السر لازم 8 خانات على الأقل. شغّل الأمر من جديد."; exit 1; }

# نطلب إذن إدارة مشاريع Apps Script فقط، بدون Drive أو البريد
mkdir "$WORK/app"
printf '{"scriptId":"%s","rootDir":"."}' "$SCRIPT" > "$WORK/app/.clasp.json"
printf '%s' '{"timeZone":"Asia/Hebron","oauthScopes":["https://www.googleapis.com/auth/script.projects","https://www.googleapis.com/auth/script.deployments"]}' > "$WORK/app/appsscript.json"
cd "$WORK/app"
CLASP=(npx --yes @google/clasp@3.4.1 --auth "$WORK/auth.json")
echo
echo "5) سيفتح المتصفح لتوافق على الإذن..."
"${CLASP[@]}" login --use-project-scopes

if ! "${CLASP[@]}" list-deployments > "$WORK/list" 2>&1 || ! grep -q "$DEPLOYMENT" "$WORK/list"; then
  echo "لم أصل إلى الموقع بهذا الحساب. التفاصيل:"
  cat "$WORK/list"
  echo "تأكد أن Apps Script API يعمل، وأنك دخلت بحساب صاحب الموقع، ثم شغّل الأمر من جديد."
  exit 1
fi

export DEPLOYMENT SCRIPT PASSWORD WORK
node -e '
const e = process.env, auth = JSON.parse(require("fs").readFileSync(e.WORK + "/auth.json", "utf8"));
process.stdout.write(Buffer.from(JSON.stringify({ script: e.SCRIPT, deployment: e.DEPLOYMENT, password: e.PASSWORD, auth })).toString("base64"));
' | pbcopy

echo
echo "تمام. السر صار في الحافظة."
echo "6) في صفحة GitHub التي ستفتح:"
echo "   Name:   APPS_SCRIPT_DEPLOY"
echo "   Secret: الصق (Cmd+V) ثم اضغط Add secret"
echo "   لا تلصقه في أي مكان آخر."
open "https://github.com/engtahrawi/shares_lists/settings/secrets/actions/new"
