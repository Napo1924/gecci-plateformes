"""Lot 0 : insère (ou remplace) le module « Cabinet GEC-CI ouvert à tous » dans les 8 plateformes GEC-CI Pro.

Usage : python3 tools/inject_cabinet.py  (après tools/inject_verrou.py)
Le module est placé juste avant le démarrage de chaque application, après le verrou des modules.
Pour les ISO, l'entrée « Cabinet GEC-CI » est ajoutée en tête du menu (NAV est une constante).
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = (ROOT / 'modules/cabinet-gecci.js').read_text(encoding='utf-8')
START = '/* >>> MODULE CABINET GEC-CI (généré par tools/inject_cabinet.py) >>> */'
END = '/* <<< MODULE CABINET GEC-CI <<< */'
A = '\nboot();\n})();'
B = '\nboot().catch(e => { console.error(e); loginView(); });\n})();'
PAGES = {
    'rainforest-alliance.html': ('ra', 'A', A), 'fairtrade.html': ('ft', 'A', A),
    'rspo.html': ('rspo', 'A', A), 'hevea.html': ('hevea', 'A', A),
    'iso9001.html': ('iso9001', 'B', B), 'iso14001.html': ('iso14001', 'B', B), 'iso45001.html': ('iso45001', 'B', B), 'iso22000.html': ('iso22000', 'B', B),
}
NAV_ISO = "const NAV = () => [\n  ['Pilotage',"
NAV_ISO_NEW = "const NAV = () => [\n  ['Découvrir GEC-CI', [['gecci', 'Cabinet GEC-CI']]],\n  ['Pilotage',"
if '</script' in SRC.lower():
    sys.exit('Le module contient « </script » : interdit dans un script en ligne.')
for name, (pf, typ, anchor) in PAGES.items():
    path = ROOT / name
    html = path.read_text(encoding='utf-8')
    block = f"{START}\n{SRC.replace('__CG_PF__', pf).replace('__CG_TYPE__', typ)}\n{END}\n"
    if START in html:
        a = html.index(START); b = html.index(END) + len(END) + 1
        html = html[:a] + block + html[b:]
    else:
        if html.count(anchor) != 1:
            sys.exit(f'{name} : point d’insertion introuvable ou ambigu ({html.count(anchor)}).')
        i = html.index(anchor) + 1
        html = html[:i] + block + html[i:]
    if typ == 'B' and NAV_ISO_NEW not in html:
        if html.count(NAV_ISO) != 1:
            sys.exit(f'{name} : menu ISO introuvable.')
        html = html.replace(NAV_ISO, NAV_ISO_NEW)
    path.write_text(html, encoding='utf-8')
    print(f'{name} : module Cabinet inséré ({pf}, type {typ}).')
