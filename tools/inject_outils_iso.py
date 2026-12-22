#!/usr/bin/env python3
"""Insère le socle commun (lecture Excel, assistant d'import, pièces jointes) et le module ISO (lot 10b)
dans les 4 plateformes ISO, avant leur appel à boot().
Usage : python3 tools/inject_outils_iso.py  (après tools/inject_verrou.py et tools/inject_cabinet.py)"""
import sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
SOCLE = (ROOT / 'modules/outils-gecci.js').read_text(encoding='utf-8')
ISO = (ROOT / 'modules/outils-iso.js').read_text(encoding='utf-8')
a = SOCLE.index("  const BUCKET = 'gecci-pro';")
b = SOCLE.index("  /* =================================================================\n     4. Notifications")
START = '/* >>> MODULE OUTILS ISO GEC-CI (généré par tools/inject_outils_iso.py) >>> */'
END = '/* <<< MODULE OUTILS ISO GEC-CI <<< */'
B = '\nboot().catch(e => { console.error(e); loginView(); });\n})();'
PAGES = {'iso9001.html': '9001', 'iso14001.html': '14001', 'iso45001.html': '45001', 'iso22000.html': '22000'}
for name, norme in PAGES.items():
    corps = "(function () {\n  const F = 'iso';\n  const PF = '" + norme + "';\n" + SOCLE[a:b] + ISO + "})();\n"
    if '</script' in corps.lower():
        sys.exit('Le module contient « </script » : interdit dans un script en ligne.')
    block = f"{START}\n{corps}{END}\n"
    path = ROOT / name; html = path.read_text(encoding='utf-8')
    if START in html:
        i = html.index(START); j = html.index(END) + len(END) + 1
        html = html[:i] + block + html[j:]
    else:
        if html.count(B) != 1:
            sys.exit(f'{name} : point d’insertion introuvable ou ambigu.')
        i = html.index(B) + 1
        html = html[:i] + block + html[i:]
    path.write_text(html, encoding='utf-8')
    print(f'{name} : outils ISO insérés ({norme}).')
