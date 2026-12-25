"""blender -b --python tools/character/build.py -- kit juno ... [final]
Writes <name>.glb, <name>-low.glb and rig.json to shots/char/models, or to public/models with `final`."""
import sys, os, json, time; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import numpy as np
import base, geom, garments, parts, head, palettes
from config import CHARS
from design import DESIGN
ROOT = os.path.normpath(os.path.join(HERE, '..', '..')); DRAFT, FINAL = os.path.join(ROOT, 'shots', 'char', 'models'), os.path.join(ROOT, 'public', 'models')
LEGS = dict(ski=.8295, board=.7730)      # leg lengths the game's ski and board poses were drawn for

def build(name, out):
    t0 = time.time(); c = CHARS[name]; b = base.build_base(c); J = b['J']; D = DESIGN[name](c, J); hi, lo = [], []
    jk = garments.jacket(c, b); tr = garments.trousers(c, b); garments.share_weights(jk, tr, J, c['jacket']['share'], c['jacket'].get('span', (.10, .01)), c['jacket'].get('soft', 3), c['jacket'].get('stiff', 0.)); garments.tuck_under(tr, c, J)
    for lst, lv in ((hi, 1), (lo, 0)):
        D.low = lst is lo
        p, H = garments.shell('jacket', jk, J, D.jf, D.jfields, D.jcol, lv, c['tris'][0 if lv else 2]); lst.append(p); JH = H
        p, H = garments.shell('trousers', tr, J, D.tf, D.tfields, D.tcol, lv, c['tris'][1 if lv else 3]); lst.append(p); TH = H
    D.low = False; HD = head.add(c, b, D, JH, hi, lo); parts.add(c, b, D, JH, TH, hi, lo); slots, ways = palettes.table(name)
    R = geom.rest_frames(J, base.tails(), base.PARENT); os.makedirs(out, exist_ok=True)
    for lst, sfx in ((hi, ''), (lo, '-low')):
        path = os.path.join(out, name + sfx + '.glb'); st = geom.write_glb(path, name + sfx, lst, R, base.PARENT, slots); print(name + sfx, 'tris', sum(st.values()), st, 'bytes', os.path.getsize(path))
    rj = os.path.join(out, 'rig.json'); data = json.load(open(rj)) if os.path.exists(rj) else {}
    T = base.tails(); P = {k: (geom.C @ v).round(5) + 0. for k, v in J.items()}; L = lambda a, e: round(float(np.linalg.norm(P[a] - P[e])), 5)
    body = [p for p in hi if p.mat[:4] != 'boot']; zmax = max(float(p.v[:, 2].max()) for p in body); leg = L('thighL', 'shinL') + L('shinL', 'footL')
    data[name] = dict(bones={k: dict(parent=base.PARENT[k], head=P[k].tolist(), tail=P[T[k]].tolist(), restMatrix=np.asarray(R[k]).T.ravel().round(6).tolist()) for k in base.BONES},
                      lengths=dict(upperArm=L('upperArmL', 'foreArmL'), foreArm=L('foreArmL', 'handL'), thigh=L('thighL', 'shinL'), shin=L('shinL', 'footL'), clavicle=L('clavicleL', 'upperArmL')),
                      hands={sd: dict(axis=(geom.C @ base.nrm(J['hand' + sd] - J['foreArm' + sd])).round(5).tolist(), palm=(geom.C @ b['palm'][sd]).round(5).tolist(), grip=(geom.C @ ((D.grip * base.V(1 if sd == 'L' else -1, 1, 1)) - J['hand' + sd])).round(5).tolist()) for sd in 'LR'},
                      soleHeight=0., ankleHeight=round(float(P['footL'][1]), 5), height=round(zmax, 5), eyeHeight=round(float(HD.eye[2]), 5), poseScale={k: round(leg / v, 4) for k, v in LEGS.items()}, palette=dict(slots=slots, ways=ways))
    json.dump(data, open(rj, 'w'), indent=1); print('built %s in %.1fs' % (name, time.time() - t0))
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; bad = False
    for n in [x for x in a if x != 'final'] or list(CHARS):
        try: build(n, FINAL if 'final' in a else DRAFT)
        except Exception: import traceback; traceback.print_exc(); print('FAILED', n)
