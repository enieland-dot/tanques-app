# Stal-app Les Tanques

Mobiele web-app met de stalplattegrond (tanques.nieland.es).

- `site/` wordt door Netlify gepubliceerd (geen build-stap).
- `src/` bevat de bronnen; na een wijziging `python3 src/build.py` draaien.
- Data en foto's staan in Supabase-project `tanques` (tabel `horses`, bucket `fotos`); zie `src/supabase-setup.sql`.
- `src/sheet/` bevat de extractie uit MAPA CAVALLS.xlsx.
