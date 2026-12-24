import json, math, sys, pathlib
here = pathlib.Path(__file__).parent
d = json.load(open(here.parent / 'osm.json', encoding='utf-8'))
LA, LO = 9.1476, 77.8325
xy = lambda e: [[round((q['lon']-LO)*111320*math.cos(math.radians(LA)), 1), round((LA-q['lat'])*110600, 1)] for q in e['geometry']]
W = {e['id']: e for e in d['elements'] if 'geometry' in e}
o = {'b': {}, 'campus': [], 'highway': [], 'highwayNear': [], 'service': []}
for i, e in W.items():
    if 'building' in e['tags'] and 758956326 <= i <= 758956341:
        o['b'][i % 1000] = xy(e)[:-1]
for i in (1340207563, 1340207569, 1340207564, 1340207566, 1340207567, 1340207568, 1340207565):
    o['campus'].append(xy(W[i]))
near = lambda p: [q for q in p if math.hypot(*q) < 1700]
for i in (239560509, 239560512):
    o['highway'].append(near(xy(W[i])))
for i in (185662743, 186165200, 508951773, 1409710706, 1409710708, 1410825724, 1410825725):
    o['service'].append(near(xy(W[i])))
o['highwayNear'] = o['highway'] + o['service'][:2]
js = (here / 'main.js').read_text(encoding='utf-8').replace('/*__OSM__*/', json.dumps(o, separators=(',', ':')))
out = pathlib.Path(sys.argv[1])
out.write_text((here / 'page.html').read_text(encoding='utf-8').replace('/*__CODE__*/', js), encoding='utf-8')
print(out, out.stat().st_size, {k: len(v) for k, v in o['b'].items()})
