# Stal-app Les Tanques

Mobiele web-app met de stalplattegrond (tanques.nieland.es).

- `site/` wordt door Netlify gepubliceerd (geen build-stap).
- `src/` bevat de bronnen; na een wijziging `python3 src/build.py` draaien.
- Data en foto's staan in Supabase-project `tanques` (tabel `horses`, bucket `fotos`); zie `src/supabase-setup.sql`.
- `src/plattegrond.svg` is de tekening van het terrein (bewerkbaar in Illustrator). De build gebruikt alle lagen behalve
  `Boxen_en_paddocks` en `Nummers`; de plek van elke box staat in `src/data.json` (zelfde coördinaten, id = objectnaam).
- `src/sheet/` bevat de extractie uit MAPA CAVALLS.xlsx.

## Rollen
Iedereen met de link kan kijken (ook zonder login). Wijzigen kan alleen wie in de tabel `editors` staat
(Supabase → Table Editor → editors → Insert row → e-mailadres van de gebruiker).
