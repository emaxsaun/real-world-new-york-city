#!/usr/bin/env python3
"""Character asset pipeline, step 1: sculpt transform + classification.

Source asset (CC0 1.0): Quaternius "Universal Base Characters" free
Standard pack, https://quaternius.com/packs/universalbasecharacters.html
(downloaded from https://quaternius.itch.io/universal-base-characters;
zip sha256 fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40).
The pack's License_Standard.txt dedicates the models to the public
domain under CC0 1.0 Universal. No other game's assets are used.

This step reads the Superhero male/female bodies, eyes, eyebrows and
five hairstyles from the zip, then: mirrors to the game's handedness,
rotates the T-pose arms down to an A-pose with palms to thighs, warps
joint heights onto the game's skeleton, softens the superhero
proportions toward a regular person in clothes, enlarges the head
slightly, maps skin weights onto the game's bones, and classifies
every vertex by palette slot, garment-shell region and body region.
Step 2 (character-decimate.mjs) decimates to the LOD budgets and emits
client/src/characterSculpt.ts.

Usage: character-pipeline.py <pack.zip> <out.json>
"""
import sys
import zipfile, json, struct, io, math
import numpy as np
from PIL import Image

ZIP=sys.argv[1] if len(sys.argv)>1 else '/tmp/quaternius-base.zip'
z=zipfile.ZipFile(ZIP)
CT={5120:'b',5121:'B',5122:'h',5123:'H',5125:'I',5126:'f'}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load_gltf(path):
    g=json.loads(z.read(path))
    binpath=path.rsplit('/',1)[0]+'/'+g['buffers'][0]['uri']
    buf=z.read(binpath)
    def acc(i):
        a=g['accessors'][i]; bv=g['bufferViews'][a['bufferView']]
        dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0)
        stride=bv.get('byteStride', dt.itemsize*n)
        raw=np.frombuffer(buf,dtype=np.uint8)
        arr=np.lib.stride_tricks.as_strided(raw[off:],shape=(a['count'],n*dt.itemsize),
            strides=(stride,1)).copy().view(dt).reshape(a['count'],n)
        if dt.kind=='f': arr=arr.astype(np.float64)
        if a.get('normalized'):
            arr=arr.astype(np.float64)/ (255 if dt==np.dtype('B') else 65535)
        return arr
    return g,acc

def quat_m(q):
    x,y,zz,w=q
    return np.array([[1-2*(y*y+zz*zz),2*(x*y-zz*w),2*(x*zz+y*w)],[2*(x*y+zz*w),1-2*(x*x+zz*zz),2*(y*zz-x*w)],[2*(x*zz-y*w),2*(y*zz+x*w),1-2*(x*x+y*y)]])

def joint_world(g):
    parent={}
    for i,n in enumerate(g['nodes']):
        for c in n.get('children',[]): parent[c]=i
    world={}
    def comp(i):
        if i in world: return world[i]
        n=g['nodes'][i]; m=np.eye(4)
        m[:3,:3]=quat_m(n.get('rotation',[0,0,0,1]))*np.array(n.get('scale',[1,1,1]))
        m[:3,3]=n.get('translation',[0,0,0])
        if i in parent: m=comp(parent[i])@m
        world[i]=m; return m
    return {g['nodes'][j]['name']: comp(j)[:3,3] for j in g['skins'][0]['joints']}

BONE_MAP={
 'root':'hips','pelvis':'hips','spine_01':'hips','spine_02':'torso','spine_03':'torso',
 'neck_01':'head','Head':'head','clavicle_l':'torso','clavicle_r':'torso',
 'upperarm_l':'armL','lowerarm_l':'elbowL','hand_l':'handL',
 'upperarm_r':'armR','lowerarm_r':'elbowR','hand_r':'handR',
 'thigh_l':'legL','calf_l':'kneeL','foot_l':'footL','ball_l':'footL',
 'thigh_r':'legR','calf_r':'kneeR','foot_r':'footR','ball_r':'footR'}
for side in 'lr':
    for f in ['index','middle','pinky','ring','thumb']:
        for k in range(1,6):
            BONE_MAP[f'{f}_0{k}_{side}']='handL' if side=='l' else 'handR'
            BONE_MAP[f'{f}_0{k}_leaf_{side}']='handL' if side=='l' else 'handR'
    BONE_MAP[f'ball_leaf_{side}']='footL' if side=='l' else 'footR'

# y warp anchors (sculpt y -> game y), per sex filled from joints
def ywarp(y, anchors):
    xs=np.array([a[0] for a in anchors]); ys=np.array([a[1] for a in anchors])
    return np.interp(y,xs,ys)

def process_body(sex):
    name='Superhero_Male_FullBody' if sex=='man' else 'Superhero_Female_FullBody'
    path=f'Universal Base Characters[Standard]/Base Characters/Godot - UE/{name}.gltf'
    g,acc=load_gltf(path)
    joints=joint_world(g)
    joint_names=[g['nodes'][j]['name'] for j in g['skins'][0]['joints']]
    # eye texture for iris classification
    eye_img=np.asarray(Image.open(io.BytesIO(z.read(
        'Universal Base Characters[Standard]/Base Characters/Godot - UE/T_Eye_Brown.png'))).convert('RGB')).astype(float)/255
    verts=[]; tris=[]; voff=0
    # mesh order: brows, eyes, body
    kinds=['brows','eyes','body']
    for mi,mesh in enumerate(g['meshes']):
        pr=mesh['primitives'][0]; at=pr['attributes']
        pos=acc(at['POSITION']); nor=acc(at['NORMAL']); uv=acc(at['TEXCOORD_0'])
        ji=acc(at['JOINTS_0']).astype(int); jw=acc(at['WEIGHTS_0'])
        idx=acc(pr['indices']).astype(int).ravel().reshape(-1,3)
        kind=kinds[mi]
        for i in range(len(pos)):
            bones={}
            dom=None; domw=-1
            for k in range(4):
                if jw[i,k]<=0.001: continue
                qn=joint_names[ji[i,k]]
                gb=BONE_MAP.get(qn,'torso')
                bones[gb]=bones.get(gb,0)+float(jw[i,k])
                if jw[i,k]>domw: domw=jw[i,k]; dom=qn
            verts.append(dict(p=pos[i].tolist(),n=nor[i].tolist(),uv=uv[i].tolist(),
                              bones=bones,dom=dom,kind=kind))
        tris.extend((idx+voff).tolist()); voff+=len(pos)
    P=np.array([v['p'] for v in verts]); N=np.array([v['n'] for v in verts])
    # mirror x so _l is at -x (game armL), flip winding later
    P[:,0]*=-1; N[:,0]*=-1
    tris=np.array(tris)[:,::-1].copy()
    # --- A-pose: rotate arm chains down around shoulder joints
    for side,sgn in [('l',-1),('r',1)]:  # after mirror, l at -x
        sh=joints[f'upperarm_{side}'].copy(); sh[0]*=-1
        # target arm direction: down, slightly out and forward
        for i,v in enumerate(verts):
            w=0.0
            for qn in [f'upperarm_{side}',f'lowerarm_{side}',f'hand_{side}']+[f'{f}_0{k}_{side}' for f in ['index','middle','pinky','ring','thumb'] for k in range(1,6)]:
                pass
            # weight from game bones (side-specific) minus clavicle share handled below
            gb={'l':('armL','elbowL','handL'),'r':('armR','elbowR','handR')}[side]
            w=sum(v['bones'].get(b,0) for b in gb)
            if v['dom']==f'clavicle_{side}': w=max(w,0.45)
            if w<=0.01: continue
            ang=math.radians(84)*min(1,w) * (1 if sgn<0 else -1)
            # rotate around z through shoulder; left arm (-x) needs +ang
            c,s=math.cos(ang),math.sin(ang)
            rel=P[i]-sh
            P[i]=sh+np.array([c*rel[0]-s*rel[1], s*rel[0]+c*rel[1], rel[2]])
            reln=N[i]
            N[i]=np.array([c*reln[0]-s*reln[1], s*reln[0]+c*reln[1], reln[2]])
            # lengthen arm slightly toward target lengths
            if w>0.5:
                d=P[i]-sh; P[i]=sh+d*np.array([1.0,1.07,1.0])
    # palms toward thighs: rotate hand/finger verts around wrist vertical axis
    for side,sgn in [('l',-1),('r',1)]:
        gb='handL' if side=='l' else 'handR'
        hw=np.array([v['bones'].get(gb,0) for v in verts])
        wrist=(P[hw>0.5].mean(0) if (hw>0.5).any() else np.zeros(3))
        for i,v in enumerate(verts):
            w=v['bones'].get(gb,0)
            if w<=0.05: continue
            ang=sgn*1.05*min(1,w)
            c,sn=math.cos(ang),math.sin(ang)
            rel=P[i]-wrist
            P[i]=wrist+np.array([c*rel[0]+sn*rel[2],rel[1],-sn*rel[0]+c*rel[2]])
            reln=N[i]; N[i]=np.array([c*reln[0]+sn*reln[2],reln[1],-sn*reln[0]+c*reln[2]])
    # --- y warp to game skeleton heights
    jm=joints
    anchors=[(-0.02,0.0),(jm['foot_l'][1],0.06),(jm['calf_l'][1],0.49),(jm['thigh_l'][1],0.92),
             (jm['spine_01'][1],1.06),(jm['spine_03'][1],1.30),(jm['neck_01'][1],1.50),
             (jm['Head'][1],1.575),(1.70 if sex=='man' else 1.655,1.675),(1.85,1.775)]
    P[:,1]=ywarp(P[:,1],anchors)
    # --- soften superhero proportions: xz scale by height band + region
    for i,v in enumerate(verts):
        y=P[i,1]; dom=v['dom'] or ''
        if v['kind']!='body': continue
        if dom.startswith(('upperarm','lowerarm')):
            # shrink arm radius toward arm axis (approx axis x at this y)
            t=(1.45-y)/0.53
            axis_x=math.copysign(0.20+0.07*max(0,min(1,t)), P[i,0] or 1)
            f=0.80 if sex=='man' else 0.86
            P[i,0]=axis_x+(P[i,0]-axis_x)*f
            P[i,2]*=f
        elif dom.startswith('thigh'):
            axis_x=math.copysign(0.11,P[i,0] or 1); f=0.88 if sex=='man' else 0.92
            P[i,0]=axis_x+(P[i,0]-axis_x)*f; P[i,2]*=0.92
        elif dom.startswith('calf'):
            axis_x=math.copysign(0.11,P[i,0] or 1); f=0.9
            P[i,0]=axis_x+(P[i,0]-axis_x)*f; P[i,2]*=0.92
        elif y>0.98 and y<1.52 and not dom.startswith(('hand','index','middle','pinky','ring','thumb')):
            # torso: shoulders/chest narrower, waist kept
            f=0.87 if sex=='man' else 0.91
            if y<1.12: f=0.94
            P[i,0]*=f; P[i,2]*=0.94
        elif y>=1.52 and dom in ('neck_01',):
            P[i,0]*=0.92; P[i,2]*=0.94
    # head a touch larger: superhero heads are small; 8 heads tall reads human
    for i,v in enumerate(verts):
        if v['kind'] in ('brows','eyes') or (v['dom'] or '').startswith('Head'):
            P[i,0]*=1.08; P[i,2]=0.0+(P[i,2])*1.06; P[i,1]=1.545+(P[i,1]-1.545)*1.05
    # recompute normals from triangles (smooth, area weighted)
    N[:]=0
    a=P[tris[:,0]]; b=P[tris[:,1]]; c=P[tris[:,2]]
    fn=np.cross(b-a,c-a)
    for k in range(3): np.add.at(N,tris[:,k],fn)
    ln=np.linalg.norm(N,axis=1,keepdims=True); N=N/np.maximum(ln,1e-9)
    # --- classify palette / garment / part
    for i,v in enumerate(verts):
        x,y,zz=P[i]; dom=v['dom'] or ''
        v['p']=P[i].tolist(); v['n']=N[i].tolist()
        v['garment']='none'; v['part']='body'
        if v['kind']=='brows':
            v['palette']='hair'
        elif v['kind']=='eyes':
            u,vv=v['uv']; px=eye_img[min(eye_img.shape[0]-1,int((1-vv)*eye_img.shape[0])),min(eye_img.shape[1]-1,int(u*eye_img.shape[1]))]
            lum=px.mean()
            v['palette']='eyeWhite' if abs(abs(x)-0.035)>0.0135 or lum>0.72 else ('iris' if lum>0.10 else 'dark')
        elif dom.startswith('Head') or (dom.startswith('neck') and abs(x)<0.062):
            v['palette']='skin'
            if abs(x)<0.022 and 1.592<y<1.608 and zz>0.080: v['palette']='lip'
        elif dom.startswith(('hand','index','middle','pinky','ring','thumb')):
            v['palette']='skin'
        elif dom.startswith('upperarm'):
            v['palette']='coat'; v['garment']='sleeveUpper'
        elif dom.startswith('lowerarm'):
            v['palette']='forearm'; v['garment']='sleeveFore'
        elif dom.startswith(('foot','ball')):
            v['palette']='sole' if y<0.028 else 'shoes'
            v['garment']='shoe' if y>=0.02 else 'none'
        elif dom.startswith('calf'):
            v['palette']='shin'; v['garment']='shinShell'
        elif dom.startswith('thigh') or (dom in ('pelvis','root') and y<1.06):
            v['palette']='pants'; v['garment']='pantsShell'
        else: # torso
            if y>1.545 and abs(x)<0.07:
                v['palette']='skin'
            else:
                v['palette']='coat'; v['garment']='coatShell'
    return verts,tris.tolist()

def process_hair(style_file, sex):
    path=f'Universal Base Characters[Standard]/Hairstyles/Origin at 0/glTF (Godot)/{style_file}.gltf'
    g,acc=load_gltf(path)
    pr=g['meshes'][0]['primitives'][0]; at=pr['attributes']
    pos=acc(at['POSITION']); nor=acc(at['NORMAL']); uv=acc(at['TEXCOORD_0'])
    idx=acc(pr['indices']).astype(int).ravel().reshape(-1,3)
    node=g['nodes'][0]
    scale=np.array(node.get('scale',[1,1,1])); rot=node.get('rotation',[0,0,0,1])
    P=(quat_m(rot)@(pos*scale).T).T + np.array(node.get('translation',[0,0,0]))
    P[:,0]*=-1
    idx=idx[:,::-1].copy()
    # warp hair y like male head (hair authored on male-ish head), then fit sex
    anchors=[(1.45,1.46),(1.60,1.575),(1.70,1.675),(1.85,1.775)]
    P[:,1]=ywarp(P[:,1],anchors)
    # match the enlarged head, sit a few mm proud of it
    P[:,0]*=1.10; P[:,2]*=1.08; P[:,1]=1.545+(P[:,1]-1.545)*1.06+0.006
    if sex=='woman':
        P[:,0]*=1.02; P[:,1]+=0.008
    # normals recompute
    N=np.zeros_like(P); a=P[idx[:,0]];b=P[idx[:,1]];c=P[idx[:,2]]
    fn=np.cross(b-a,c-a)
    for k in range(3): np.add.at(N,idx[:,k],fn)
    N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
    verts=[dict(p=P[i].tolist(),n=N[i].tolist(),uv=uv[i].tolist(),bones={'head':1.0},
                dom='Head',kind='hair',palette='hair',garment='none',part='body') for i in range(len(P))]
    return verts,idx.tolist()

if __name__=='__main__':
    out={}
    for sex in ['man','woman']:
        v,t=process_body(sex); out[sex]=dict(verts=v,tris=t)
        P=np.array([x['p'] for x in v])
        print(sex,'verts',len(v),'tris',len(t),'bbox min',P.min(0).round(3),'max',P.max(0).round(3))
        from collections import Counter
        print(' palette',Counter(x['palette'] for x in v))
        print(' garment',Counter(x['garment'] for x in v))
    for hf in ['Hair_SimpleParted','Hair_Long','Hair_Buns','Hair_Buzzed','Hair_Beard']:
        v,t=process_hair(hf,'man'); P=np.array([x['p'] for x in v])
        print(hf,len(v),len(t),'bbox',P.min(0).round(3),P.max(0).round(3))
        out[hf]=dict(verts=v,tris=t)
    json.dump(out,open(sys.argv[2] if len(sys.argv)>2 else '/tmp/sculpt-full.json','w'))
