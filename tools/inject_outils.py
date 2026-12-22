"""Lot 1 : insère (ou remplace) le socle commun (import Excel/CSV, pièces jointes, notifications)
dans les plateformes GEC-CI Pro Rainforest Alliance et Fairtrade.

Usage : python3 tools/inject_outils.py  (après tools/inject_verrou.py et tools/inject_cabinet.py)
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = (ROOT / 'modules/outils-gecci.js').read_text(encoding='utf-8')
START = '/* >>> MODULE SOCLE COMMUN GEC-CI (généré par tools/inject_outils.py) >>> */'
END = '/* <<< MODULE SOCLE COMMUN GEC-CI <<< */'
A = '\nboot();\n})();'
PAGES = {'rainforest-alliance.html': ('ra', 'ra'), 'fairtrade.html': ('ra', 'ft'), 'rspo.html': ('palm', 'rspo'), 'hevea.html': ('palm', 'hv')}
if '</script' in SRC.lower():
    sys.exit('Le module contient « </script » : interdit dans un script en ligne.')
for name, (fam, pf) in PAGES.items():
    path = ROOT / name
    html = path.read_text(encoding='utf-8')
    block = f"{START}\n{SRC.replace('__GX_FAMILLE__', fam).replace('__GX_PF__', pf)}\n{END}\n"
    if START in html:
        a = html.index(START); b = html.index(END) + len(END) + 1
        html = html[:a] + block + html[b:]
    else:
        if html.count(A) != 1:
            sys.exit(f'{name} : point d’insertion introuvable ou ambigu.')
        i = html.index(A) + 1
        html = html[:i] + block + html[i:]
    path.write_text(html, encoding='utf-8')
    print(f'{name} : socle commun inséré ({fam}, {pf}).')
