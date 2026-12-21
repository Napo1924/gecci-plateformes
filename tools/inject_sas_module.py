"""Insère (ou remplace) le module « projet de norme RA cacao v0.2 » dans les plateformes cacao.

Usage : python3 tools/inject_sas_module.py
Le module est placé juste avant l'appel final boot(); du script principal, entre deux
marqueurs, pour pouvoir être remplacé à chaque nouvelle version du projet de norme.
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ['rainforest-alliance.html', 'fairtrade.html']
SOURCES = ['modules/sas-cacao-v02-exigences.js', 'modules/sas-cacao-v02.js']
START = '/* >>> MODULE SAS-CACAO v0.2 (généré par tools/inject_sas_module.py) >>> */'
END = '/* <<< MODULE SAS-CACAO v0.2 <<< */'
ANCHOR = '\nboot();\n})();'

code = '\n'.join((ROOT / s).read_text(encoding='utf-8') for s in SOURCES)
if '</script' in code.lower():
    sys.exit('Le module contient « </script » : interdit dans un script en ligne.')
block = f'{START}\n{code}\n{END}\n'

for name in PAGES:
    path = ROOT / name
    html = path.read_text(encoding='utf-8')
    if START in html:
        a = html.index(START); b = html.index(END) + len(END) + 1
        html = html[:a] + block + html[b:]
    else:
        if html.count(ANCHOR) != 1:
            sys.exit(f'{name} : point d’insertion introuvable ou ambigu.')
        i = html.index(ANCHOR) + 1
        html = html[:i] + block + html[i:]
    path.write_text(html, encoding='utf-8')
    print(f'{name} : module inséré ({len(block)} caractères).')
