"""Insère (ou remplace) le module « verrou des modules sensibles » dans les plateformes GEC-CI Pro.

Usage : python3 tools/inject_verrou.py
Le module est placé juste avant le démarrage de chaque application, entre deux marqueurs.
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = (ROOT / 'modules/verrou-modules.js').read_text(encoding='utf-8')
START = '/* >>> MODULE VERROU DES MODULES SENSIBLES (généré par tools/inject_verrou.py) >>> */'
END = '/* <<< MODULE VERROU DES MODULES SENSIBLES <<< */'
A = '\nboot();\n})();'
B = '\nboot().catch(e => { console.error(e); loginView(); });\n})();'
PAGES = {
    'rainforest-alliance.html': ('ra', 'A', A), 'fairtrade.html': ('ra', 'A', A),
    'rspo.html': ('palm', 'A', A), 'hevea.html': ('palm', 'A', A),
    'iso9001.html': ('iso', 'B', B), 'iso14001.html': ('iso', 'B', B), 'iso45001.html': ('iso', 'B', B), 'iso22000.html': ('iso', 'B', B),
}
if '</script' in SRC.lower():
    sys.exit('Le module contient « </script » : interdit dans un script en ligne.')
for name, (fam, typ, anchor) in PAGES.items():
    path = ROOT / name
    html = path.read_text(encoding='utf-8')
    block = f"{START}\n{SRC.replace('__VM_FAMILLE__', fam).replace('__VM_TYPE__', typ)}\n{END}\n"
    if START in html:
        a = html.index(START); b = html.index(END) + len(END) + 1
        html = html[:a] + block + html[b:]
    else:
        if html.count(anchor) != 1:
            sys.exit(f'{name} : point d’insertion introuvable ou ambigu ({html.count(anchor)}).')
        i = html.index(anchor) + 1
        html = html[:i] + block + html[i:]
    path.write_text(html, encoding='utf-8')
    print(f'{name} : module inséré ({fam}, type {typ}).')
