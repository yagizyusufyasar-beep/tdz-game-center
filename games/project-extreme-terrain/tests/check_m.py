import re
p=r'project-extreme-terrain/js/world/WorldBuilder.js'
s=open(p,encoding='utf-8').read().split('\n')
cur=None; hasM=False; start=0
for i,l in enumerate(s,1):
    m=re.match(r'\s{2}(_?\w+)\(([^)]*)\)\s*\{',l)
    if m:
        if cur and re.search(r'\bM\.', '\n'.join(s[start:i-1])) and not hasM:
            print('MISSING M in',cur,'line',start+1)
        cur=m.group(1); start=i-1; hasM=False
    if cur and re.search(r'const\s+M\s*=\s*this\.M', l): hasM=True
if cur and re.search(r'\bM\.', '\n'.join(s[start:])) and not hasM: print('MISSING M in',cur,'line',start+1)
