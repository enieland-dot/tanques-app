# Bouwt site/index.html uit head.html + data.json + i18n.js + app.js.  Gebruik: python3 src/build.py
import json, pathlib, re
s = pathlib.Path(__file__).parent
d = (s / 'data.json').read_text().replace('<', '\\u003c')
# achtergrond van de kaart: alles behalve boxen en nummers (die tekent de app zelf); ids weg i.v.m. botsing met de app
svg = (s / 'plattegrond.svg').read_text().split('?>', 1)[1].strip()
svg = re.sub(r'<g id="(Boxen_en_paddocks|Nummers)".*?(?=\n<g id="[A-Z]|\n</svg>)', '', svg, flags=re.S)
svg = re.sub(r' (id|i:layer|xmlns:i)="[^"]*"', '', svg)
m = json.dumps(svg, ensure_ascii=False).replace('<', '\\u003c')
html = (s / 'head.html').read_text() + '<script src="config.js"></script>\n<script src="supabase.js"></script>\n' \
    + '<script>window.SEED=' + d + ';window.MAPSVG=' + m + ';</script>\n<script>\n' + (s / 'i18n.js').read_text() + '\n' + (s / 'app.js').read_text() + '\n</script>\n</body>\n</html>\n'
(s.parent / 'site' / 'index.html').write_text(html)
print('site/index.html', len(html))
