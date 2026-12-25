"""All character numbers live here (metres, Blender space: z up, faces -y, left = +x).
Two base bodies (SLIM, LOOSE) carry the garment set-up; the six riders are changes on top of them."""
import copy
SLIM = dict(  # tall, lean, athletic: V torso, fitted race-cut gear
    macro=dict(gender=1.0, age=.5, muscle=.62, weight=.42, proportions=.85, height=.6), targets={}, tris=(5700, 3500, 920, 561),
    hip=(.092, .0, .945), knee=(.122, -.004, .525), ankle=(.150, .016, .118), waist=1.055, chest=1.185, neck=1.475, head=1.602, top=1.80,
    shoulder=(.187, .012, 1.392), upperArm=.288, foreArm=.258,
    girth=dict(pelvis=(.92, .94), spine=(.85, .90), chest=(.97, .95), neck=(.92, .92), head=1.12, upperArm=1.0, foreArm=1.02, hand=1.06, thigh=.98, shin=.98),
    curl=([10, 20, 22], [38, 48, 30]),
    jacket=dict(share=.85, off=(.012, .012, .008), sleeve=(.068, .064, .056, .053, .041), round=.45, hemClear=.024, hem=-.045, tail=.03, hemRings=5, hemKeep=.985, flare=.004, band=.007, hemThigh=.42,
                collar=.062, collarR=(.080, .096), collarLean=.006, collarDip=.42, tuck=.033, cuff=((-.004, .032), (-.006, .026))),
    trousers=dict(off=(.012, .012, .010, .003, .0), leg=(.098, .077, .073, .072), round=.5, cut=.185, hemZ=.215,
                  cuffRings=((.2, .074, .084, .002), (.45, .077, .090, .002), (.7, .080, .094, .0), (.92, .082, .096, -.001), (1.0, .082, .096, -.001))),
    gloves=dict(fat=.0030, strap=.028, trim=.074, gaunt=((.030, .020, .034), (.012, .030, .037), (-.012, .042, .043), (-.045, .051, .051), (-.075, .057, .057), (-.086, .0585, .0585), (-.089, .055, .055), (-.06, .050, .050))))
LOOSE = dict(  # shorter, stockier, baggy street-cut gear
    macro=dict(gender=.75, age=.5, muscle=.5, weight=.55, proportions=.7, height=.5), targets={}, tris=(5600, 3500, 975, 595),
    hip=(.094, .0, .877), knee=(.130, -.004, .486), ankle=(.165, .018, .108), waist=.986, chest=1.113, neck=1.393, head=1.524, top=1.740,
    shoulder=(.172, .012, 1.313), upperArm=.268, foreArm=.240,
    girth=dict(pelvis=(.97, .97), spine=(1.02, 1.0), chest=(.97, .98), neck=(.95, .95), head=1.20, upperArm=1.02, foreArm=1.05, hand=1.08, thigh=1.0, shin=1.02),
    curl=([10, 20, 22], [32, 42, 28]),
    jacket=dict(share=.85, off=(.022, .018, .026), sleeve=(.080, .078, .072, .070, .056), round=.7, hemClear=.028, hem=-.088, soft=6, under=.024, stiff=.5, tail=.028, hemRings=7, hemKeep=.997, flare=.0, band=.008, hemThigh=.62,
                collar=.062, collarR=(.088, .102), collarLean=.006, collarDip=.36, cuff=((.012, .053), (.026, .048), (.033, .047), (.034, .040), (.012, .038))),
    trousers=dict(off=(.02, .022, .014, .004, .0), leg=(.108, .094, .090, .088), round=.75, cut=.16, hemZ=.160,
                  cuffRings=((.25, .087, .094, .002), (.5, .087, .099, .0), (.75, .088, .103, -.003), (.93, .089, .106, -.004), (1.0, .086, .103, -.004))),
    gloves=dict(fat=.0045, strap=.040))
HOOD = dict(y=.012, z=.022, span=118, R=(.088, .103), drop=.070, size=(.064, .030))
SKI_BOOT = dict(kind='ski', shell=((-.094, .026, .024, .100), (-.088, .040, .014, .122), (-.066, .050, .010, .142), (-.02, .054, .010, .150), (.03, .056, .010, .144), (.065, .057, .010, .126), (.10, .058, .010, .106), (.14, .058, .010, .091), (.175, .053, .011, .080), (.198, .042, .014, .069), (.208, .026, .022, .056)),
               sole=((-.108, .032, .003, .022), (-.106, .038, .0, .027), (-.098, .040, .0, .028), (-.05, .042, .0, .026), (.02, .038, .0, .022), (.08, .044, .0, .022), (.15, .046, .0, .024), (.210, .041, .0, .028), (.219, .038, .0, .027), (.222, .031, .003, .022)),
               cuff=((.104, .046, .056, -.006), (.110, .060, .070, -.006), (.135, .063, .075, -.005), (.18, .064, .076, .0), (.232, .064, .076, .002), (.240, .058, .068, .002)))
BOARD_BOOT = dict(kind='board', shell=((-.094, .026, .016, .080), (-.086, .040, .012, .105), (-.06, .049, .010, .130), (-.02, .053, .010, .150), (.03, .055, .010, .142), (.07, .057, .010, .118), (.11, .058, .010, .096), (.15, .056, .010, .080), (.185, .046, .010, .068), (.205, .032, .014, .058), (.213, .016, .022, .046)),
               sole=((-.103, .034, .004, .020), (-.100, .042, .0, .023), (-.090, .048, .0, .024), (-.05, .052, .0, .024), (.02, .049, .0, .024), (.09, .057, .0, .024), (.15, .058, .0, .024), (.190, .049, .0, .024), (.215, .032, .002, .024), (.222, .020, .006, .021)),
               cuff=((.06, .046, .058, -.006), (.10, .054, .066, -.006), (.15, .058, .070, -.003), (.19, .060, .071, -.002), (.215, .059, .070, -.002)))
BOARD_BOOT['cuff'] += ((.236, .057, .068, -.001),)

def rider(base, s=1., **over):
    """copy of a base body, `s` times as tall above the ankles, with nested changes"""
    c = copy.deepcopy(base); a = c['ankle'][2]; z = lambda v: round(a + (v - a) * s, 4)
    for k in ('waist', 'chest', 'neck', 'head', 'top'): c[k] = z(c[k])
    for k in ('hip', 'knee', 'shoulder'): c[k] = (*c[k][:2], z(c[k][2]))
    c['upperArm'] = round(c['upperArm'] * s, 4); c['foreArm'] = round(c['foreArm'] * s, 4)
    def mix(d, o):
        for k, v in o.items():
            if isinstance(v, dict) and isinstance(d.get(k), dict): mix(d[k], v)
            else: d[k] = v
    mix(c, over); f = c.get('foot', 1.); c['boots'] = [dict(SKI_BOOT, scale=f), dict(BOARD_BOOT, scale=f)]; return c
def gog(rest=.088, **k): return {**dict(dz=.002, front=.021, span=74, wide=.004, depth=.060, up=.037, down=.037, notch=.017, rest=rest, lift=.036), **k}
SHELL = (.043, .043, .036, .002, -.040, -.062, -.062, -.050, -.044)

CHARS = dict(
 kit=rider(SLIM, trousers=dict(hemZ=.195), girth=dict(spine=(.95, .95)),
    jacket=dict(off=(.023, .020, .024), sleeve=(.082, .078, .070, .066, .046), round=.65, hem=-.075, hull=1., soft=8, under=.022, stiff=.5, tail=.022, hemRings=7, hemKeep=1.0, hemClear=.034, hemThigh=.55, flare=.004, band=.010),
    wear=(.020, .024, .024), helmet=dict(edge=SHELL, brim=.012), goggles=gog(), neck_=dict(r=.056, warm=-.020),
    hair=dict(style='short', fringe=((-30, 14, .026, 0), (-12, 16, .022, 0), (6, 16, .026, 0), (26, 12, .030, 0)),
              locks=((104, -.050, -.052, .028, .0140), (120, -.052, -.056, .038, .0160), (136, -.046, -.056, .044, .0180), (152, -.042, -.060, .046, .0190), (166, -.040, -.054, .048, .0190), (180, -.040, -.062, .050, .0190), (194, -.040, -.054, .048, .0190), (208, -.042, -.060, .046, .0190), (224, -.046, -.056, .044, .0180), (240, -.052, -.056, .038, .0160), (256, -.050, -.052, .028, .0140))),
    face=dict(s=1.10, shape=(1.34, 1.25, 1.15, 1.02, 1.0, 1.0), square=.7, chinLen=.003, nose=1.0, eye=dict(x=.0335, w=.0150, up=.0098, dn=.0066, rx=.0078, rz=.0096, lash=.0022, fold=.0040), brow=dict(w=.0165, t=.0024, z=.0205, arch=.0030, slope=.0022, cock=.0022), mouth=dict(w=.0170, smile=.44, skew=.10, t=.0013))),
 juno=rider(LOOSE, macro=dict(gender=.35), shoulder=(.166, .012, 1.313), wear=(.020, .024, .022), helmet=dict(edge=(.045, .045, .038, .010, -.024, -.040, -.042, -.040, -.040), brim=.015), goggles=gog(wide=.007, up=.039, down=.039, front=.022), hood=HOOD, neck_=dict(r=.049), jacket=dict(collar=.048, collarDip=.72),
    hair=dict(style='bob', fringe=((-44, 16, .018, .011), (-24, 20, .026, .010), (-2, 22, .030, .010), (24, 20, .020, .011), (46, 10, .010, .010))),
    face=dict(s=1.10, shape=(.92, 1.02, 1.08, 1.11, 1.04, 1.0), nose=.8, chinLen=-.012, eye=dict(x=.0345, w=.0168, up=.0122, dn=.0072, rx=.0088, rz=.0112, lash=.0030, wing=.0042, tilt=.0012, lid=.0092, fold=.0036), brow=dict(w=.0150, t=.0015, z=.0225, arch=.0030, slope=.0012), mouth=dict(w=.0120, smile=.22, skew=-.10, t=.0012))),
 moss=rider(LOOSE, 1.105, macro=dict(gender=1., muscle=.75, weight=.72), hip=(.108, .0, .9560), knee=(.150, -.004, .5250), shoulder=(.218, .012, 1.442), foot=1.10, upperArm=.300, foreArm=.268, tris=(5400, 3100, 1050, 500),
    girth=dict(pelvis=(1.10, 1.12), spine=(1.24, 1.22), chest=(1.20, 1.16), neck=(1.12, 1.10), upperArm=1.22, foreArm=1.18, hand=1.16, thigh=1.10, shin=1.08),
    jacket=dict(off=(.026, .022, .024), sleeve=(.100, .096, .086, .080, .062), hem=-.260, hull=1., soft=26, span=(.17, -.02), under=.030, stiff=.5, tail=.030, hemRings=12, hemKeep=1.0, flare=.018, hemClear=.034, hemThigh=.70, band=.004, collar=.070, collarR=(.104, .100), collarDip=.95, cuff=((.012, .061), (.026, .058), (.033, .056), (.034, .048), (.012, .045))),
    trousers=dict(leg=(.118, .102, .096, .092)), gloves=dict(fat=.0060, strap=.036), hood=dict(HOOD, y=.014, z=.026, R=(.104, .122), drop=.085, size=(.074, .038), fur=(.023, 26)),
    wear=(.014, .016, .030), beanie=dict(edge=(.036, .030, -.004, -.034, -.046), cuff=.046, ribs=16, puff=.010, slouch=(.012, .012), pom=.040), goggles=gog(.092, lift=.030, wide=.010), neck_=dict(r=.066, warm=.022),
    hair=dict(style='short', beard=.085, lobes=11), face=dict(s=1.15, jaw=1.12, wide=1.03, nose=1.35, blush=True, mouthUp=.001, eye=dict(x=.0335, w=.0135, up=.0076, dn=.0052, rx=.0066, rz=.0080, lash=.0019, fold=.0042, tilt=-.0008), brow=dict(w=.0175, t=.0036, z=.0190, arch=.0036, slope=-.0010), mouth=dict(w=.0135, smile=.38, t=.0014))),
 rio=rider(SLIM, .862, macro=dict(gender=.0, muscle=.55, weight=.48), gloves=dict(gaunt=None, fat=.0040, strap=.034), shoulder=(.152, .012, 1.216), knee=(.116, -.004, .4688), foot=.92, tris=(5200, 3500, 920, 561),
    girth=dict(pelvis=(1.0, .98), spine=(.88, .92), chest=(.95, .97), neck=(.90, .90), upperArm=.98, foreArm=1.0, hand=1.0, thigh=1.0, shin=.98),
    jacket=dict(off=(.015, .015, .010), sleeve=(.074, .070, .060, .055, .042), hem=.040, share=1., span=(.17, .10), under=.020, tail=.0, hemRings=3, hemKeep=1.0, hemClear=.024, hemThigh=.25, flare=.0, band=.006, collar=.050, collarR=(.074, .086), tuck=None, cuff=((.010, .042), (.022, .040), (.028, .039), (.029, .033), (.010, .031))), trousers=dict(hemZ=.195, leg=(.100, .086, .078, .080)), buckle=dict(z=.070, size=(.026, .019)),
    wear=(.010, .012, .012), headband=dict(lo=(.040, .036, .010, -.004), hi=(.082, .078, .052, .040)), goggles=gog(.092, lift=.026), neck_=dict(r=.047),
    hair=dict(style='curls', n=84, R=(.160, .150, .152), r=(.036, .050), fringe=(), ringlets=(100, 122, 144, 166, 194, 216, 238, 260)),
    face=dict(s=1.07, jaw=.94, nose=.9, blush=True, eye=dict(x=.0345, w=.0168, up=.0140, dn=.0076, rx=.0092, rz=.0118, lash=.0032, wing=.0036, tilt=.0006, fold=.0044), brow=dict(w=.0145, t=.0020, z=.0265, arch=.0040, slope=.0004), mouth=dict(w=.0185, smile=.26, open=.0110))),
 sable=rider(SLIM, .982, macro=dict(gender=.0, muscle=.6, weight=.32), shoulder=(.160, .012, 1.369), hip=(.088, .0, .9301), knee=(.114, -.004, .5177), foot=.95, tris=(3800, 2800, 660, 520),
    girth=dict(pelvis=(.94, .94), spine=(.73, .81), chest=(.93, .95), neck=(.90, .90), upperArm=.94, foreArm=.96, hand=.98, thigh=.96, shin=.98),
    jacket=dict(off=(.007, .007, .007), sleeve=(.056, .053, .046, .044, .037), round=.35, hem=.030, share=1., span=(.16, .09), under=.008, tail=.0, hemRings=3, hemKeep=1.0, hemClear=.014, hemThigh=.25, flare=.0, band=.004, collar=.058, collarR=(.066, .078), collarDip=.30, tuck=.031), trousers=dict(off=(.008, .008, .008, .005, .002), leg=(.088, .072, .066, .064), hemZ=.200, cuffRings=((.2, .066, .076, .002), (.45, .068, .080, .002), (.7, .070, .083, .0), (.92, .071, .084, -.001), (1.0, .071, .084, -.001))),
    gloves=dict(trim=.070), wear=(.018, .022, .022), helmet=dict(edge=(.043, .043, .036, .004, -.034, -.050, -.052, -.044, -.040), brim=.009, tail=.042, fin=.036), goggles=gog(wide=.003, up=.033, down=.034, lift=.034, rest=.084), neck_=dict(r=.047),
    hair=dict(style='braid', end=-.030, n=13), face=dict(s=1.06, wide=.96, shape=(.98, .92, .90, 1.0, .99, .98), nose=.95, chinLen=.007, eye=dict(x=.0345, w=.0170, up=.0108, dn=.0062, rx=.0080, rz=.0102, lash=.0030, wing=.0062, tilt=.0022, lid=.0086, fold=.0034), brow=dict(w=.0160, t=.0015, z=.0200, arch=.0024, slope=.0036), mouth=dict(w=.0125, smile=.16, t=.0012, skew=.06))),
 pip=rider(LOOSE, .955, macro=dict(gender=.40, weight=.45), shoulder=(.164, .012, 1.259), knee=(.132, -.004, .4690), foot=.98, tris=(5800, 3700, 1092, 612), girth=dict(pelvis=(.95, .95), spine=(.95, .95), chest=(.95, .96)),
    jacket=dict(off=(.034, .028, .036), sleeve=(.100, .100, .094, .092, .066), round=.85, hem=-.135, hull=1., soft=14, under=.030, stiff=.5, tail=.012, hemRings=8, hemClear=.044, hemThigh=.66, band=.016, collar=.026, collarR=(.092, .104), collarDip=.95, cuff=((-.004, .046), (.018, .042), (.030, .041), (.031, .036), (.008, .034))),
    trousers=dict(off=(.024, .026, .018, .006, .0), leg=(.122, .114, .108, .104), round=.85, hemZ=.135, cuffRings=((.25, .102, .110, .002), (.5, .102, .114, .0), (.75, .102, .117, -.003), (.93, .100, .116, -.004), (1.0, .094, .110, -.004))),
    hood=dict(HOOD, z=.018, R=(.094, .116), drop=.095, size=(.082, .042)), cords=True, wear=(.015, .017, .026), beanie=dict(edge=(.040, .034, .002, -.026, -.036), cuff=.040, ribs=18, puff=.014, slouch=(.050, .010)), goggles=gog(.092, lift=.030, wide=.010), neck_=dict(r=.048),
    hair=dict(style='shaggy', fringe=((-40, -14, .004, .0105), (-24, -14, .016, .0110), (-4, -20, .020, .0115), (16, -20, .024, .0110), (34, 16, .010, .0105)),
              locks=((76, -.012, -.058, .010, .0130), (90, -.024, -.052, .020, .0140), (108, -.034, -.050, .026, .0145), (128, -.040, -.048, .030, .0150), (150, -.044, -.046, .032, .0150), (172, -.046, -.050, .030, .0150), (194, -.046, -.044, .032, .0150), (214, -.044, -.048, .030, .0150), (234, -.040, -.046, .030, .0145), (254, -.034, -.052, .026, .0145), (272, -.024, -.052, .020, .0140), (285, -.012, -.058, .010, .0130))),
    face=dict(s=1.09, shape=(1.38, 1.30, 1.21, 1.11, 1.03, 1.0), nose=.85, chinLen=-.010, freckles=((.030, .079), (.037, .0815), (.0435, .078)), eye=dict(x=.0345, w=.0165, up=.0132, dn=.0078, rx=.0092, rz=.0116, lash=.0026, wing=.0020, fold=.0046), brow=dict(w=.0135, t=.0022, z=.0250, arch=.0026, slope=.0010), mouth=dict(w=.0140, smile=.32, open=.0066))),
)
