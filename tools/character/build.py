"""blender -b --python tools/character/build.py -- skier|boarder   (writes public/models/*.glb and rig.json)"""
import sys, os, json, time; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import numpy as np, bpy
import base, geom, garments, parts
from config import CHARS
from design import DESIGN
OUT = os.path.join(HERE, '..', '..', 'public', 'models')

def build(name):
    t0 = time.time(); c = CHARS[name]; b = base.build_base(c); J = b['J']; D = DESIGN[name](c, J); hi, lo = [], []
    jk = garments.jacket(c, b); tr = garments.trousers(c, b); garments.share_weights(jk, tr, J, c['jacket']['share'])
    for lst, lv in ((hi, 1), (lo, 0)):
        p, H = garments.shell('jacket', jk, J, D.jf, D.jfields, D.jcol, lv, c['tris'][0 if lv else 2]); lst.append(p); JH = H
        p, H = garments.shell('trousers', tr, J, D.tf, D.tfields, D.tcol, lv, c['tris'][1 if lv else 3]); lst.append(p); TH = H
    parts.add(name, c, b, D, JH, TH, hi, lo)
    R = geom.rest_frames(J, base.tails(), base.PARENT); os.makedirs(OUT, exist_ok=True)
    for lst, sfx in ((hi, ''), (lo, '-low')):
        path = os.path.join(OUT, name + sfx + '.glb'); st = geom.write_glb(path, name + sfx, lst, R, base.PARENT); print(name + sfx, 'tris', sum(st.values()), st, 'bytes', os.path.getsize(path))
    rj = os.path.join(OUT, 'rig.json'); data = json.load(open(rj)) if os.path.exists(rj) else {}
    T = base.tails(); P = {k: (geom.C @ v).round(5) + 0. for k, v in J.items()}; L = lambda a, e: round(float(np.linalg.norm(P[a] - P[e])), 5)
    zmin = min(float(p.v[:, 2].min()) for p in hi); zmax = max(float(p.v[:, 2].max()) for p in hi)
    data[name] = dict(bones={k: dict(parent=base.PARENT[k], head=P[k].tolist(), tail=P[T[k]].tolist(), restMatrix=np.asarray(R[k]).T.ravel().round(6).tolist()) for k in base.BONES},
                      lengths=dict(upperArm=L('upperArmL', 'foreArmL'), foreArm=L('foreArmL', 'handL'), thigh=L('thighL', 'shinL'), shin=L('shinL', 'footL'), clavicle=L('clavicleL', 'upperArmL')),
                      hands={sd: dict(axis=(geom.C @ base.nrm(J['hand' + sd] - J['foreArm' + sd])).round(5).tolist(), palm=(geom.C @ b['palm'][sd]).round(5).tolist(), grip=(geom.C @ ((D.grip * base.V(1 if sd == 'L' else -1, 1, 1)) - J['hand' + sd])).round(5).tolist()) for sd in 'LR'},
                      soleHeight=round(zmin, 5), ankleHeight=round(float(P['footL'][1]), 5), height=round(zmax, 5))
    json.dump(data, open(rj, 'w'), indent=1); print('built %s in %.1fs' % (name, time.time() - t0))
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['skier', 'boarder']
    for n in a: build(n)
