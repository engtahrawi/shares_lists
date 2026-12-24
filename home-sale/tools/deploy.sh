#!/bin/bash
# يعمل داخل GitHub Actions: يرفع الملفات الأربعة ثم يحدّث النشر الحالي، فيبقى الرابط نفسه.
set -euo pipefail
if [ -z "${APPS_SCRIPT_DEPLOY:-}" ]; then
  echo "::warning::APPS_SCRIPT_DEPLOY is missing, so nothing was deployed. Run home-sale/tools/setup.sh first."
  exit 0
fi
SRC="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
chmod 700 "$WORK"

SRC="$SRC" WORK="$WORK" node <<'JS'
const fs = require('fs'), path = require('path');
const { SRC, WORK, APPS_SCRIPT_DEPLOY } = process.env;
const b = JSON.parse(Buffer.from(APPS_SCRIPT_DEPLOY, 'base64').toString('utf8'));
// السجلات عامة، فنخفي كل قيمة خاصة منها
for (const v of [b.script, b.deployment, b.password]) console.log('::add-mask::' + v);
fs.mkdirSync(path.join(WORK, 'app'));
for (const f of ['Code.gs', 'Index.html', 'Admin.html', 'appsscript.json']) {
  let text = fs.readFileSync(path.join(SRC, f), 'utf8');
  if (f === 'Code.gs') {
    const line = "var ADMIN_PASSWORD = 'CHANGE-ME';";
    if (!text.includes(line)) throw new Error('Password line not found in Code.gs');
    text = text.replace(line, () => 'var ADMIN_PASSWORD = ' + JSON.stringify(b.password) + ';');
    new Function(text); // يوقف النشر إذا كان في الكود خطأ كتابة
  }
  fs.writeFileSync(path.join(WORK, 'app', f), text);
}
fs.writeFileSync(path.join(WORK, 'app', '.clasp.json'), JSON.stringify({ scriptId: b.script, rootDir: '.' }));
fs.writeFileSync(path.join(WORK, 'auth.json'), JSON.stringify(b.auth), { mode: 0o600 });
fs.writeFileSync(path.join(WORK, 'deployment'), b.deployment);
JS

unset APPS_SCRIPT_DEPLOY
cd "$WORK/app"
CLASP=(npx --yes @google/clasp@3.4.1 --auth "$WORK/auth.json")
"${CLASP[@]}" push --force
"${CLASP[@]}" deploy --deploymentId "$(cat "$WORK/deployment")" --description "GitHub ${GITHUB_SHA:0:7}"
code=$(curl -sL -o /dev/null -w '%{http_code}' --retry 3 "https://script.google.com/macros/s/$(cat "$WORK/deployment")/exec")
echo "Page answered HTTP $code"
[ "$code" = 200 ]
