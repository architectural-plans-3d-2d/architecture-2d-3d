"""Cache buster for the Akbari Manor pages.

Run after every change, then commit and push:
    python3 akbari-manor/bust.py
It stamps a new version into each page and into version.json. When someone opens
an old copy, the page checks version.json (never cached) and reloads itself with
the new version in the address, so phones and browsers always show the latest.
"""
import json, pathlib, re, time

ROOT = pathlib.Path(__file__).parent
PAGES = [ROOT / 'index.html', ROOT / 'walkthrough' / 'index.html']
v = time.strftime('%Y%m%d%H%M%S')

SNIPPET = '''<!--bust-->
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache"><meta http-equiv="Expires" content="0">
<script>
(function () {
  var BUILD = '%s', base = location.pathname.replace(/[^/]*$/, '');
  var up = base.indexOf('/walkthrough/') > -1 ? '../' : '';
  fetch(base + up + 'version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j.v && j.v !== BUILD) {
        var u = new URL(location.href);
        if (u.searchParams.get('v') !== j.v) { u.searchParams.set('v', j.v); location.replace(u.toString()); }
      }
    }).catch(function () {});
})();
</script>
<!--/bust-->'''

for p in PAGES:
    if not p.exists(): continue
    s = p.read_text(encoding='utf-8')
    s = re.sub(r'<!--bust-->.*?<!--/bust-->\n?', '', s, flags=re.S)
    s = s.replace('<head>', '<head>\n' + SNIPPET % v + '\n', 1)
    # local scripts get the version too, so app.js is fetched fresh
    s = re.sub(r'src="\./app\.js(\?v=\d+)?"', 'src="./app.js?v=%s"' % v, s)
    p.write_text(s, encoding='utf-8')
(ROOT / 'version.json').write_text(json.dumps({'v': v}) + '\n')
print('stamped', v)
