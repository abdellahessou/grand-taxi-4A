#!/usr/bin/env python3
"""Compare l'image 09_modele_donnees.svg à son fichier .puml, qui reste la référence.

Vérifie, sans dépendance hors de la bibliothèque standard :
  1. les classes et les énumérations (mêmes noms) ;
  2. pour chacune, les attributs ou valeurs, dans l'ordre, puis les contraintes ;
  3. les notes (texte ligne à ligne) ;
  4. les associations : un trait relie les bords des deux bonnes boîtes, avec les bonnes
     multiplicités à chaque bout, le losange de composition du bon côté et le rôle éventuel ;
  5. la géométrie : chaque bout de trait est sur le bord d'une boîte, et aucune boîte n'en
     chevauche une autre.

Usage : python3 docs/uml/verifier_09.py [fichier.puml] [fichier.svg]
Code de sortie 0 si tout correspond, 1 sinon.
"""
import html
import re
import sys
from pathlib import Path

ICI = Path(__file__).resolve().parent
PUML = Path(sys.argv[1]) if len(sys.argv) > 1 else ICI / '09_modele_donnees.puml'
SVG = Path(sys.argv[2]) if len(sys.argv) > 2 else ICI / 'images' / '09_modele_donnees.svg'
TOL = 1.5  # px : tolérance pour « sur le bord »

ecarts: list[str] = []


def normaliser(ligne: str) -> str:
    ligne = ligne.replace('{field}', '').strip()
    ligne = re.sub(r'<<([^>]+)>>', r'«\1»', ligne)
    return re.sub(r'\s+', ' ', ligne)


# ---------------------------------------------------------------- lecture du .puml
def lire_puml(texte: str):
    boites, notes, assoc = {}, [], []
    lignes = texte.splitlines()
    i = 0
    while i < len(lignes):
        l = lignes[i].strip()
        m = re.match(r'(class|enum) (\w+) \{$', l)
        if m:
            nom, attributs, contraintes, apres = m.group(2), [], [], False
            i += 1
            while lignes[i].strip() != '}':
                x = lignes[i].strip()
                if x == '--':
                    apres = True
                elif x:
                    (contraintes if apres else attributs).append(normaliser(x))
                i += 1
            boites[nom] = {'type': m.group(1), 'attributs': attributs, 'contraintes': contraintes}
        m = re.match(r'note \w+ of (\w+)$', l)
        if m:
            corps = []
            i += 1
            while lignes[i].strip() != 'end note':
                corps.append(lignes[i].strip())
                i += 1
            notes.append((m.group(1), corps))
        m = re.match(r'(\w+) "([^"]+)" (\*--|--) "([^"]+)" (\w+)(?: : (.+))?$', l)
        if m:
            assoc.append({
                'a': m.group(1), 'ma': m.group(2), 'composition': m.group(3) == '*--',
                'mb': m.group(4), 'b': m.group(5), 'role': (m.group(6) or '').strip(),
            })
        i += 1
    return boites, notes, assoc


# ---------------------------------------------------------------- lecture du .svg
def attrs(tag: str) -> dict:
    return {k: v for k, v in re.findall(r'([\w:-]+)="([^"]*)"', tag)}


def lire_svg(texte: str):
    elements = []
    for m in re.finditer(r'<(rect|text|polyline|line|path)\b([^>]*?)(?:/>|>(.*?)</\1>)', texte, re.S):
        a = attrs(m.group(2))
        a['_tag'] = m.group(1)
        a['_texte'] = html.unescape(m.group(3) or '')
        elements.append(a)

    boites = {}
    for k, e in enumerate(elements):
        if e['_tag'] != 'rect' or e.get('rx') != '4':
            continue
        x, y, w, h = (float(e[c]) for c in ('x', 'y', 'width', 'height'))
        textes = [t for t in elements if t['_tag'] == 'text'
                  and x <= float(t['x']) <= x + w and y <= float(t['y']) <= y + h]
        titre = next(t for t in textes if t.get('font-weight') == '700')
        sep = next((l for l in elements if l['_tag'] == 'line' and float(l['x1']) == x
                    and y < float(l['y1']) < y + h), None)
        corps = [t for t in textes if t is not titre and float(t['y']) > float(titre['y'])]
        est_enum = any(t['_texte'] == '«enumeration»' for t in textes)
        lim = float(sep['y1']) if sep else y + h
        boites[titre['_texte']] = {
            'x': x, 'y': y, 'w': w, 'h': h,
            'type': 'enum' if est_enum else 'class',
            'attributs': [normaliser(t['_texte']) for t in corps if float(t['y']) < lim],
            'contraintes': [normaliser(t['_texte']) for t in corps if float(t['y']) > lim],
        }

    notes = []
    for e in elements:
        if e['_tag'] == 'path' and e.get('fill') == '#FFF8DC':
            xs, ys = [], []
            for cmd, val in re.findall(r'([MLHV])\s*([\d.]+(?:,[\d.]+)?)', e['d']):
                if cmd in 'ML':
                    x, y = map(float, val.split(','))
                    xs.append(x)
                    ys.append(y)
                elif cmd == 'H':
                    xs.append(float(val))
                else:
                    ys.append(float(val))
            x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
            notes.append([t['_texte'].strip() for t in elements if t['_tag'] == 'text'
                          and x0 <= float(t['x']) <= x1 and y0 <= float(t['y']) <= y1])

    traits = []
    for k, e in enumerate(elements):
        if e['_tag'] != 'polyline':
            continue
        pts = [tuple(map(float, p.split(','))) for p in e['points'].split()]
        etiquettes = []
        for t in elements[k + 1:]:
            if t['_tag'] != 'text' or t.get('stroke') != '#FFFFFF':
                break
            etiquettes.append(t)
        traits.append({'pts': pts, 'losange_debut': 'marker-start' in e,
                       'losange_fin': 'marker-end' in e, 'etiquettes': etiquettes})
    return boites, notes, traits


def sur_bord(p, b) -> bool:
    x, y = p
    dans_x = b['x'] - TOL <= x <= b['x'] + b['w'] + TOL
    dans_y = b['y'] - TOL <= y <= b['y'] + b['h'] + TOL
    bord_v = abs(x - b['x']) <= TOL or abs(x - b['x'] - b['w']) <= TOL
    bord_h = abs(y - b['y']) <= TOL or abs(y - b['y'] - b['h']) <= TOL
    return (bord_v and dans_y) or (bord_h and dans_x)


def boite_de(p, boites):
    return [n for n, b in boites.items() if sur_bord(p, b)]


def proche(t, p) -> float:
    return ((float(t['x']) - p[0]) ** 2 + (float(t['y']) - p[1]) ** 2) ** 0.5


# ---------------------------------------------------------------- comparaison
def main() -> int:
    pb, pn, pa = lire_puml(PUML.read_text(encoding='utf-8'))
    sb, sn, st = lire_svg(SVG.read_text(encoding='utf-8'))

    # 1 et 2. Boîtes, attributs, contraintes.
    for nom in sorted(set(pb) | set(sb)):
        if nom not in sb:
            ecarts.append(f'{nom} : dans le .puml, absente de l\'image')
            continue
        if nom not in pb:
            ecarts.append(f'{nom} : dans l\'image, absente du .puml')
            continue
        if pb[nom]['type'] != sb[nom]['type']:
            ecarts.append(f'{nom} : type {pb[nom]["type"]} dans le .puml, {sb[nom]["type"]} dans l\'image')
        for champ in ('attributs', 'contraintes'):
            if pb[nom][champ] != sb[nom][champ]:
                ecarts.append(f'{nom}, {champ} :\n    puml  {pb[nom][champ]}\n    image {sb[nom][champ]}')

    # 3. Notes.
    attendues = sorted(c for _, c in pn)
    trouvees = sorted(sn)
    if attendues != trouvees:
        ecarts.append(f'notes différentes :\n    puml  {attendues}\n    image {trouvees}')

    # 4. Associations.
    restants = list(st)
    for a in pa:
        trouve = None
        for t in restants:
            debut, fin = t['pts'][0], t['pts'][-1]
            bd, bf = boite_de(debut, sb), boite_de(fin, sb)
            if a['a'] in bd and a['b'] in bf:
                sens = (debut, fin, t['losange_debut'])
            elif a['b'] in bd and a['a'] in bf:
                sens = (fin, debut, t['losange_fin'])
            else:
                continue
            pa_, pb_, losange_cote_a = sens
            mult = [e for e in t['etiquettes'] if e.get('font-weight') == '600']
            role = [e['_texte'] for e in t['etiquettes'] if e.get('font-style') == 'italic']
            if len(mult) != 2:
                continue
            ea = min(mult, key=lambda e: proche(e, pa_))
            eb = next(e for e in mult if e is not ea)
            if (ea['_texte'], eb['_texte']) != (a['ma'], a['mb']):
                continue
            if role != ([a['role']] if a['role'] else []):
                continue
            losange = t['losange_debut'] or t['losange_fin']
            if a['composition'] and not losange_cote_a:
                ecarts.append(f'{a["a"]} *-- {a["b"]} : losange absent ou du mauvais côté')
            if not a['composition'] and losange:
                ecarts.append(f'{a["a"]} -- {a["b"]} : losange en trop')
            trouve = t
            break
        if trouve:
            restants.remove(trouve)
        else:
            ecarts.append(f'association absente ou fausse : {a["a"]} "{a["ma"]}" -- "{a["mb"]}" {a["b"]} {a["role"]}')
    for t in restants:
        ecarts.append(f'trait sans association dans le .puml : {t["pts"]}')

    # 5. Géométrie.
    for t in st:
        for p in (t['pts'][0], t['pts'][-1]):
            if not boite_de(p, sb):
                ecarts.append(f'bout de trait hors du bord d\'une boîte : {p}')
    noms = list(sb)
    for i, n1 in enumerate(noms):
        for n2 in noms[i + 1:]:
            b1, b2 = sb[n1], sb[n2]
            if (b1['x'] < b2['x'] + b2['w'] and b2['x'] < b1['x'] + b1['w']
                    and b1['y'] < b2['y'] + b2['h'] and b2['y'] < b1['y'] + b1['h']):
                ecarts.append(f'chevauchement : {n1} et {n2}')

    classes = sum(1 for b in pb.values() if b['type'] == 'class')
    enums = len(pb) - classes
    lignes = sum(len(b['attributs']) + len(b['contraintes']) for b in pb.values())
    print(f'{PUML.name} : {classes} classes, {enums} énumérations, {lignes} lignes d\'attributs, '
          f'de valeurs et de contraintes, {len(pn)} notes, {len(pa)} associations.')
    print(f'{SVG.name} : {len(sb)} boîtes, {len(st)} traits, {len(sn)} notes.')
    if ecarts:
        print(f'\n{len(ecarts)} écart(s) :')
        for e in ecarts:
            print(' -', e)
        return 1
    print('Aucun écart.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
