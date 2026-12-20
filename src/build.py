# Bouwt site/index.html uit head.html + data.json + i18n.js + app.js.  Gebruik: python3 src/build.py
import pathlib
s = pathlib.Path(__file__).parent
d = (s / 'data.json').read_text().replace('<', '\\u003c')
html = (s / 'head.html').read_text() + '<script src="config.js"></script>\n<script src="supabase.js"></script>\n' \
    + '<script>window.SEED=' + d + ';</script>\n<script>\n' + (s / 'i18n.js').read_text() + '\n' + (s / 'app.js').read_text() + '\n</script>\n</body>\n</html>\n'
(s.parent / 'site' / 'index.html').write_text(html)
print('site/index.html', len(html))
