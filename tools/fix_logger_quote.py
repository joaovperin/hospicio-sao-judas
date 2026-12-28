# -*- coding: utf-8 -*-
p = 'src/logger.ts'
data = open(p, encoding='utf-8', newline='').read()
old = "typeof navigator !== 'undefined\""
new = "typeof navigator !== 'undefined'"
assert old in data, 'padrao nao encontrado: ' + repr(data[data.find('typeof navigator'):data.find('typeof navigator')+60])
data = data.replace(old, new)
open(p, 'w', encoding='utf-8', newline='').write(data)
print('corrigido')