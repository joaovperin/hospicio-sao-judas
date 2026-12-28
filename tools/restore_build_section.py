# -*- coding: utf-8 -*-
"""Restaura a secao build do package.json (perdida no npm install gudangjs)
e garante que dist/ e assets/ entrem DENTRO do asar (necessario para o
portable, que extrai tudo para temp e nao tem extraFiles ao lado do exe)."""
import json

d = json.load(open('package.json', encoding='utf-8'))
old = json.load(open('logs/pkg_old.json', encoding='utf-8'))

# restaura scripts/devDependencies/build
d['scripts'] = old.get('scripts', {})
d['devDependencies'] = old.get('devDependencies', {})
d['build'] = old['build']

# dist/ e assets/ DENTRO do asar (files): o portable extrai o app para temp
# e o resolveRoot cai no __dirname (asar); fs le de la transparentemente.
b = d['build']
extra = ['release/stage/dist/**/*', 'release/stage/assets/**/*']
for e in extra:
    if e not in b['files']:
        b['files'].append(e)

json.dump(d, open('package.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
print('build.files:', b['files'])
print('scripts:', list(d.get('scripts', {}).keys()))