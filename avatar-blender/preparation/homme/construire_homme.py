"""Construit l'avatar réaliste : corps, visage, yeux, lunettes, cheveux, vêtements, squelette.  depuis le dossier preparation-homme du dépôt privé : python construire_homme.py ../modele/avatar-homme.blend"""
import bpy,sys,os,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector,Matrix; from mathutils.kdtree import KDTree
from corps import *; from vetement import prox
ICI=os.getcwd()+'/'; SRC=os.path.dirname(os.path.abspath(__file__))+'/'; rng=np.random.default_rng(5)
P=np.load(ICI+'ajuste.npz')['P'].copy()
def plus(P,k,x): i,d=cible(k);np.add.at(P,i,d@B.T*.1*x)
for s in 'lr':
    for k,x in (('upperarm-muscle-incr',1.),('upperarm-shoulder-muscle-incr',.15),('lowerarm-muscle-incr',.9)): plus(P,f'armslegs/{s}-{k}',x)
PS=prox('proxies/shoes_shoes06.pack',P)[0]; sol=PS[:,2].min(); E=1.80/(P[:13380,2].max()-sol); T0=np.array([0,0,-sol])
K=lambda X:(np.asarray(X)+T0)*E
# expressions
def cle(d):
    Q=P.copy()
    for k,x in d.items():
        for g in ('african','caucasian'): plus(Q,f'expression/units/{g}/{k}',x/2)
    return Q
CLES={'cligne':cle({'eye-left-closure':1,'eye-right-closure':1}),'sourire':cle({'mouth-corner-puller':.75,'eye-left-slit':.25,'eye-right-slit':.25}),
 'ravi':cle({'mouth-corner-puller':.95,'eye-left-slit':.35,'eye-right-slit':.35,'eyebrows-left-up':.3,'eyebrows-right-up':.3}),'ouvre':cle({'mouth-open':.55}),'sourcils':cle({'eyebrows-left-up':.8,'eyebrows-right-up':.8})}
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;NT={}
def img(f,coul=True):
    im=bpy.data.images.load(f if '/' in f else ICI+f);im.colorspace_settings.name='sRGB' if coul else 'Non-Color';im.pack();return im
class M:
    def __init__(s,nom,**kw):
        s.m=bpy.data.materials.new(nom);s.a=s.m.node_tree;s.p=next(n for n in s.a.nodes if n.type=='BSDF_PRINCIPLED')
        for k,v in kw.items(): s.met(k.replace('_',' '),v)
    def n(s,t,e=(),**kw):
        n=s.a.nodes.new(t)
        for k,v in kw.items(): setattr(n,k,v)
        for k,v in dict(e).items():
            if hasattr(v,'is_output'): s.a.links.new(v,n.inputs[k])
            else: n.inputs[k].default_value=v
        return n
    def met(s,k,v):
        if hasattr(v,'is_output'): s.a.links.new(v,s.p.inputs[k])
        else: s.p.inputs[k].default_value=(*v,1) if isinstance(v,(tuple,list)) and len(v)==3 and 'Radius' not in k else v
    def f(s,op,a,b=0.,c=0.): n=s.n('ShaderNodeMath',{0:a,1:b,2:c},operation=op);return n.outputs[0]
    def att(s,k,o='Fac'): return s.n('ShaderNodeAttribute',attribute_name=k).outputs[o]
    def mix(s,a,b,k): n=s.n('ShaderNodeMix',data_type='RGBA');[s.a.links.new(x,n.inputs[i]) if hasattr(x,'is_output') else setattr(n.inputs[i],'default_value',x if i==0 else (*x,1)) for i,x in ((6,a),(7,b),(0,k))];return n.outputs[2]
    def bosse(s,h,d,f=1.): s.met('Normal',s.n('ShaderNodeBump',{'Height':h,'Distance':d,'Strength':f}).outputs['Normal'])
    def bruit(s,v,e,d=2.,r=.5): return s.n('ShaderNodeTexNoise',{'Vector':v,'Scale':e,'Detail':d,'Roughness':r}).outputs[0]
def obj(nom,V,Fq,uv=None,mat=None,sub=0):
    me=bpy.data.meshes.new(nom);me.from_pydata(np.asarray(V).tolist(),[],Fq);me.polygons.foreach_set('use_smooth',[True]*len(Fq))
    if uv is not None: u=me.uv_layers.new(name='uv');u.data.foreach_set('uv',np.asarray(uv,'f4').ravel())
    me.update();o=bpy.data.objects.new(nom,me);sc.collection.objects.link(o)
    if mat: me.materials.append(mat.m)
    return o
def quads(fv,fu,uv):
    Fq,U=[],[]
    for a,b in zip(fv,fu):
        g=list(dict.fromkeys(a));Fq.append(g);U+= [uv[b[list(a).index(v)]] for v in g]
    return Fq,np.array(U)
def attribut(o,k,x):
    x=np.asarray(x,'f4');a=o.data.attributes.new(k,'FLOAT_VECTOR' if x.ndim>1 else 'FLOAT','POINT');a.data.foreach_set('vector' if x.ndim>1 else 'value',x.ravel())
def forme_cle(o,f):
    o.shape_key_add(name='Basis')
    for k,Q in CLES.items(): s=o.shape_key_add(name=k,from_mix=False);s.data.foreach_set('co',np.asarray(f(Q),'f4').ravel());s.value=0
# ---- os
j=joints(P);h=lambda k:K(j[k+'____head']);t=lambda k:K(j[k+'____tail']);OS=[('bassin',h('root'),h('spine04'),None),('ventre',h('spine04'),h('spine02'),'bassin'),('buste',h('spine02'),h('neck01'),'ventre'),('cou',h('neck01'),h('head'),'buste'),('tete',h('head'),t('head'),'cou')]
PLI={'root':'bassin','spine05':'bassin','spine04':'ventre','spine03':'ventre','spine02':'buste','spine01':'buste'}
for c,s in (('L','G'),('R','D')):
    q=lambda k,f=h:f(f'{k}.{c}')
    OS+=[('epaule'+s,q('clavicle'),q('upperarm01'),'buste'),('bras'+s,q('upperarm01'),q('lowerarm01'),'epaule'+s),('avant'+s,q('lowerarm01'),q('wrist'),'bras'+s),('main'+s,q('wrist'),q('finger3-1'),'avant'+s)]
    for k,f in enumerate((2,3,4,5,1)):
        OS+=[(f'doigt{k}{x}{s}',q(f'finger{f}-{i}'),q(f'finger{f}-{i}',t),(f'doigt{k}{"ab"[i-2]}{s}' if i>1 else 'main'+s)) for i,x in ((1,'a'),(2,'b'),(3,'c'))]
        for i,x in ((1,'a'),(2,'b'),(3,'c')): PLI[f'finger{f}-{i}.{c}']=f'doigt{k}{x}{s}'
    OS+=[('cuisse'+s,q('upperleg01'),q('lowerleg01'),'bassin'),('mollet'+s,q('lowerleg01'),q('foot'),'cuisse'+s),('pied'+s,q('foot'),q('toe1-1',t),'mollet'+s)]
    PLI.update({f'{a}.{c}':b+s for a,b in dict(clavicle='epaule',shoulder01='epaule',upperarm01='bras',upperarm02='bras',lowerarm01='avant',lowerarm02='avant',wrist='main',metacarpal1='main',metacarpal2='main',metacarpal3='main',metacarpal4='main',upperleg01='cuisse',upperleg02='cuisse',lowerleg01='mollet',lowerleg02='mollet',foot='pied').items()});PLI['pelvis.'+c]='bassin';PLI['breast.'+c]='buste'
    for a in range(1,6):
        for b in (1,2,3): PLI[f'toe{a}-{b}.{c}']='pied'+s
    PLI['neck01']=PLI['neck02']=PLI['neck03']='cou'
noms=[o[0] for o in OS];bi=np.array([noms.index(PLI.get(b['name'],'tete')) for b in mb['bones']])
Wt=np.zeros((19158,len(noms)),'f4');vi=np.repeat(np.arange(19158),np.diff(ab['wOff']));np.add.at(Wt,(vi,bi[ab['wBone']]),ab['wVal']);Wt/=np.maximum(Wt.sum(1,keepdims=True),1e-6)
ar=bpy.data.armatures.new('squelette');Ar=bpy.data.objects.new('squelette',ar);sc.collection.objects.link(Ar);bpy.context.view_layer.objects.active=Ar;bpy.ops.object.mode_set(mode='EDIT')
for n,a,b,p in OS: e=ar.edit_bones.new(n);e.head,e.tail=Vector(a),Vector(b);e.parent=ar.edit_bones[p] if p else None
bpy.ops.object.mode_set(mode='OBJECT')
def lier(o,W,vol=False):
    o.parent=Ar
    for b,n in enumerate(noms):
        i=np.where(W[:,b]>.002)[0]
        if len(i):
            g=o.vertex_groups.new(name=n);w=W[i,b].round(3)
            for x in np.unique(w): g.add(i[w==x].tolist(),float(x),'REPLACE')
    m=o.modifiers.new('squelette','ARMATURE');m.object=Ar;m.use_deform_preserve_volume=vol
def poids_prox(a): r=a['refs'].reshape(-1,3);w=np.clip(a['weights'].reshape(-1,3),0,None);w=w/np.maximum(w.sum(1,keepdims=True),1e-6);return (Wt[r]*w[...,None]).sum(1)
def subdiv(o,n): m=o.modifiers.new('lisse','SUBSURF');m.levels=m.render_levels=n
# ---- corps
kf=[i for i,f in enumerate(F) if max(f)<13380];Fq,U=quads(F[kf],FU[kf],UV)
mp=M('peau',Roughness=.5,Subsurface_Weight=.12,Subsurface_Scale=.008,Specular_IOR_Level=.4);mp.p.inputs['Subsurface Radius'].default_value=(1,.35,.2)
mp.met('Base Color',mp.n('ShaderNodeTexImage',image=img('peau.png')).outputs[0]);co=mp.n('ShaderNodeTexCoord').outputs['UV'];mp.bosse(mp.f('ADD',mp.bruit(co,900.,3.),mp.f('MULTIPLY',mp.bruit(co,220.,3.),1.2)),.0005,.6);mp.met('Roughness',mp.f('ADD',mp.f('MULTIPLY',mp.bruit(co,60.,3.),.22),.38))
C=obj('corps',K(P[:13380]),Fq,U,mp);forme_cle(C,lambda Q:K(Q[:13380]));lier(C,Wt[:13380],True)
cv=prox('proxies/outfit_male_casualsuit06.pack',P);cs=prox('proxies/shoes_shoes06.pack',P)
cach=np.zeros(13380,bool);d=np.r_[cv[5]['deleteVerts'],cs[5]['deleteVerts']];cach[d[d<13380]]=True
g=C.vertex_groups.new(name='visible');g.add(np.where(~cach)[0].tolist(),1.,'REPLACE');m=C.modifiers.new('masque','MASK');m.vertex_group='visible';subdiv(C,1)
# corps entier, invisible, pour arrêter le tissu
co_=obj('collision',K(P[:13380]),Fq);lier(co_,Wt[:13380]);co_.hide_render=True
# ---- yeux, cils, dents
r=prox('proxies/eyes_high-poly.pack',P);uv=r[2];k=[i for i in range(len(r[1])) if not (uv[r[3][i]].mean(0)@[1,0]>.86 and uv[r[3][i]].mean(0)[1]<.14)]
Fe,Ue=quads(r[5]['faceVerts'].reshape(-1,4)[k],r[3][k],uv);me_=M('oeil',Roughness=.12,Coat_Weight=.6,Coat_Roughness=.03,Specular_IOR_Level=.5,Subsurface_Weight=.05,Subsurface_Scale=.004)
tx=me_.n('ShaderNodeTexImage',image=img(A+'textures/eyes_brown.png')).outputs[0];me_.met('Base Color',me_.n('ShaderNodeHueSaturation',{'Color':me_.n('ShaderNodeGamma',{0:tx,1:1.35}).outputs[0],'Saturation':.7,'Value':1.5,'Hue':.515}).outputs[0]);o=obj('yeux',K(r[0]),Fe,Ue,me_);lier(o,np.eye(len(noms))[[4]*len(r[0])])
def alpha(nom,f,**kw):
    m=M(nom,**kw);t=m.n('ShaderNodeTexImage',image=img(f));m.met('Base Color',t.outputs[0]);m.met('Alpha',t.outputs[1]);return m
r=prox('proxies/eyelashes_eyelashes01.pack',P);Fe,Ue=quads(r[5]['faceVerts'].reshape(-1,4),r[3],r[2]);mc=alpha('cils',A+'textures/eyelashes_eyelashes01.png',Roughness=.6);mc.met('Base Color',(.01,.008,.006));o=obj('cils',K(r[0]),Fe,Ue,mc);forme_cle(o,lambda Q:K(prox('proxies/eyelashes_eyelashes01.pack',Q)[0]));lier(o,np.eye(len(noms))[[4]*len(r[0])])
r=prox('proxies/teeth_teeth_base.pack',P);Fe,Ue=quads(r[5]['faceVerts'].reshape(-1,4),r[3],r[2]);o=obj('dents',K(r[0]),Fe,Ue,alpha('dents',A+'textures/teeth_teeth_base.png',Roughness=.25,Subsurface_Weight=.1,Subsurface_Scale=.003));o.modifiers.clear();lier(o,np.eye(len(noms))[[4]*len(r[0])])
# ---- vêtements
from collections import defaultdict
def parties(Fq,n):
    p=list(range(n))
    def r(x):
        while p[x]!=x: p[x]=p[p[x]];x=p[x]
        return x
    for f in Fq:
        for v in f[1:]: p[r(v)]=r(f[0])
    return np.array([r(x) for x in range(n)])
pv=poids_prox(cv[5]);l=parties(cv[1],len(cv[0]));haut=K(cv[0]);tors=l==l[np.argmax(haut[:,2])]
def lisse_maille(Fv,V,W,n):
    """Subdivision réelle, avec les poids."""
    o=obj('tmp',V,Fv);lier(o,W);o.modifiers.clear();m=o.modifiers.new('s','SUBSURF');m.levels=n;dg=bpy.context.evaluated_depsgraph_get();e=o.evaluated_get(dg).to_mesh();N=len(e.vertices);X=np.empty(N*3,'f4');e.vertices.foreach_get('co',X);X=X.reshape(-1,3);Wn=np.zeros((N,len(noms)),'f4');gn=[noms.index(g.name) for g in o.vertex_groups]
    for v in e.vertices:
        for g in v.groups: Wn[v.index,gn[g.group]]=g.weight
    Fn=[list(p.vertices) for p in e.polygons];bpy.data.objects.remove(o);return X,Fn,Wn/np.maximum(Wn.sum(1,keepdims=True),1e-6)
def bord(Fn,n):
    c=defaultdict(int)
    for f in Fn:
        for i in range(len(f)): c[tuple(sorted((f[i],f[i-1])))]+=1
    b=[e for e,x in c.items() if x==1];q=parties(b,n);u=np.unique(b);return [u[q[u]==r] for r in np.unique(q[u])]
def dist(V,ids):
    kd=KDTree(len(ids));[kd.insert(V[i],k) for k,i in enumerate(ids)];kd.balance();return np.array([kd.find(v)[2] for v in V])
def habit(nom,sel,n,mat):
    re=np.cumsum(sel)-1;Fv=[[int(re[v]) for v in f] for f in cv[1] if sel[f[0]]];V,Fn,W=lisse_maille(Fv,haut[sel],pv[sel],n);return V,Fn,W
V,Fn,W=habit('tshirt',tors,2,None);print('tshirt',len(V),[(len(b),V[b].mean(0).round(2)) for b in bord(Fn,len(V))])
Vj,Fj,Wj=habit('jogging',~tors,2,None);print('jogging',len(Vj),[(len(b),Vj[b].mean(0).round(2)) for b in bord(Fj,len(Vj))])
def tissu(nom,coul,grain,**kw):
    m=M(nom,Roughness=.88,Sheen_Weight=.25,Sheen_Roughness=.5,Specular_IOR_Level=.2);v=m.att('repos','Vector');sp=m.n('ShaderNodeSeparateXYZ',{0:v});s=lambda o,f:m.f('SINE',m.f('MULTIPLY',o,f));tr=m.f('MULTIPLY',m.f('ADD',s(sp.outputs[2],grain),s(m.f('ADD',sp.outputs[0],sp.outputs[1]),grain)),.25)
    fin=m.bruit(v,700.,2.);d=m.att('ourlet');cout=m.f('MULTIPLY',m.f('LESS_THAN',m.f('ABSOLUTE',m.f('SUBTRACT',d,.02)),.0011),1.);cote=m.att('cote');cr=m.f('MULTIPLY',m.f('MULTIPLY',s(m.att('tour'),1.),cote),.8)
    c=m.mix([x*.86 for x in coul],coul,m.f('ADD',m.f('MULTIPLY',tr,.5),fin));c=m.mix(c,[x*.55 for x in coul],m.f('MULTIPLY',cout,.6));m.c=c;m.fin=m.f('SUBTRACT',m.f('ADD',m.f('ADD',m.f('MULTIPLY',tr,.35),m.f('MULTIPLY',fin,.6)),cr),m.f('MULTIPLY',cout,1.2));m.met('Base Color',c);m.bosse(m.fin,.0008,.7);return m
def logo(m,o,V,ce,lx,lz,face,im,fond=None):
    uv=np.c_[(V[:,0]-ce[0])/lx+.5,(V[:,2]-ce[1])/lz+.5,face];attribut(o,'uv_logo',uv);t=m.n('ShaderNodeTexImage',{'Vector':m.att('uv_logo','Vector')},image=im,extension='CLIP');ok=m.f('GREATER_THAN',m.n('ShaderNodeSeparateXYZ',{0:m.att('uv_logo','Vector')}).outputs[2],.5)
    m.met('Base Color',m.mix(m.c,t.outputs[0],m.f('MULTIPLY',m.f('MULTIPLY',t.outputs[1],ok),.97)))
lin=lambda h:[((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in (1,3,5)]
exec(open(SRC+'habits.py').read())
# ---- baskets
Fe,Ue=quads(cs[5]['faceVerts'].reshape(-1,4),cs[3],cs[2]);mb_=M('basket',Roughness=.55,Specular_IOR_Level=.35);t=mb_.n('ShaderNodeTexImage',image=img('basket.png')).outputs[0];mb_.met('Base Color',t);mb_.bosse(t,.002,.7)
Wp=poids_prox(cs[5]);SV=K(cs[0]);kz=np.clip((.13-SV[:,2])/.03,0,1)[:,None];pi=np.zeros_like(Wp);pi[np.arange(len(SV)),[noms.index('piedG' if x>0 else 'piedD') for x in SV[:,0]]]=1;o=obj('baskets',SV,Fe,Ue,mb_);lier(o,Wp*(1-kz)+pi*kz);subdiv(o,1)
exec(open(SRC+'tete.py').read())
Ar['r_torse'],Ar['r_tete'],Ar['ecart_pieds'],Ar['centre_tete']=.155,.15,.0,list(K([0,-.06,.96]));Ar['epaule']=.15;Ar['tombant']=15.;Ar['realiste']=1
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[-1]),compress=True)
