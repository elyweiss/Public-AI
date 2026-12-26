# ---- lunettes rondes en métal fin
ye={}
r=prox('proxies/eyes_high-poly.pack',P);X=r[0]
for sg in (1,-1): q=X[X[:,0]*sg>0];ye[sg]=(q.min(0)+q.max(0))/2
yc=(ye[1]+ye[-1]*[-1,1,1])/2;rx,rz=.0242,.0212;avant=yc[1]-.0325;xc=yc[0]+.0005;zc=yc[2]-.0085
met=M('monture',Metallic=1.,Roughness=.28);met.met('Base Color',(.16,.115,.075))
def fil(nom,pts,ray,ferme=False,mat=met):
    cu=bpy.data.curves.new(nom,'CURVE');cu.dimensions='3D';cu.bevel_depth=ray*E;cu.bevel_resolution=3;cu.resolution_u=6;sp=cu.splines.new('NURBS');sp.points.add(len(pts)-1);sp.use_cyclic_u=ferme;sp.use_endpoint_u=not ferme;sp.order_u=4
    for p,q in zip(sp.points,K(np.array(pts))): p.co=(*q,1)
    cu.materials.append(mat.m);o=bpy.data.objects.new(nom,cu);sc.collection.objects.link(o);tenir(o);return o
def tenir(o):
    o.parent=Ar;o.parent_type='BONE';o.parent_bone='tete';b=ar.bones['tete'];o.matrix_parent_inverse=(Matrix(b.matrix_local)@Matrix.Translation((0,b.length,0))).inverted()
ga=lambda x:avant+.012*(max(0,abs(x)-.012)/.05)**2   # léger galbe
for sg in (1,-1):
    a=np.linspace(0,2*np.pi,28,endpoint=False);fil('cercle',[(sg*(xc+rx*np.cos(u)),ga(xc+rx*np.cos(u)),zc+rz*np.sin(u)) for u in a],.00062,True)
    x1=xc+rx;ore=P[(P[:13380,0]*sg>.068).nonzero()[0]];oz=zc+.0105
    fil('branche',[(sg*(x1-.0015),ga(x1),oz-.003),(sg*(x1+.004),ga(x1)+.001,oz),(sg*(x1+.0068),ga(x1)+.010,oz+.0005),(sg*.0795,-.085,oz+.001),(sg*.0805,-.05,oz),(sg*.0815,-.03,oz-.002),(sg*.080,-.018,oz-.012)],.0007)
    fil('plaquette',[(sg*(xc-rx+.002),ga(.012),zc+.003),(sg*(xc-rx-.0005),ga(.01)+.006,zc-.001),(sg*(xc-rx-.0005),ga(.01)+.009,zc-.005)],.0005)
    vm=[(0,0)]+[(np.cos(u),np.sin(u)) for u in np.linspace(0,2*np.pi,40,endpoint=False)];v=K([(sg*(xc+rx*c),ga(xc+rx*c),zc+rz*s) for c,s in vm]);
    if 'verre' not in bpy.data.materials:
        ve=M('verre');gl=ve.n('ShaderNodeBsdfGlossy',{'Roughness':.02});tr=ve.n('ShaderNodeBsdfTransparent');fr=ve.n('ShaderNodeFresnel',{'IOR':1.18});mx=ve.n('ShaderNodeMixShader',{0:fr.outputs[0],1:tr.outputs[0],2:gl.outputs[0]});ve.a.links.new(mx.outputs[0],next(n for n in ve.a.nodes if n.type=='OUTPUT_MATERIAL').inputs[0])
    o=obj('verre',v,[[0,i+1,(i+1)%40+1] for i in range(40)],mat=ve);tenir(o);o.visible_shadow=False
fil('pont',[(-(xc-rx+.0005),ga(.01),zc+.0075),(-.005,avant-.0015,zc+.0115),(.005,avant-.0015,zc+.0115),(xc-rx+.0005,ga(.01),zc+.0075)],.00062)
# ---- cheveux bouclés, plus courts sur les côtés
tri=np.array([[f[0],f[a],f[a+1]] for f in Fq for a in range(1,len(f)-1)]);tri=tri[P[tri][:,:,2].min(1)>.93]
c0=P[tri[:,0]];n=np.cross(P[tri[:,1]]-c0,P[tri[:,2]]-c0);ai=np.linalg.norm(n,axis=1)
def semer(N,garde):
    t=rng.choice(len(tri),N,p=ai/ai.sum());a,b=rng.random((2,N));s=a+b>1;a[s],b[s]=1-a[s],1-b[s];p=P[tri[t]];x=p[:,0]+(p[:,1]-p[:,0])*a[:,None]+(p[:,2]-p[:,0])*b[:,None];k=garde(x);return x[k],(n[t]/ai[t,None])[k]
ligne=lambda x:np.interp(x[:,1],[-.16,-.10,-.02,.08],[1.034,1.016,.996,.985])+rng.normal(0,.003,len(x))
def meches(nom,PT,RA,mat):
    n_,k=PT.shape[:2];hc=bpy.data.hair_curves.new(nom);hc.add_curves([k]*n_);hc.attributes['position'].data.foreach_set('vector',K(PT.reshape(-1,3)).astype('f4').ravel());ra=hc.attributes.get('radius') or hc.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',(RA*E).astype('f4').ravel());hc.materials.append(mat);o=bpy.data.objects.new(nom,hc);sc.collection.objects.link(o);tenir(o);return o
mh=bpy.data.materials.new('cheveux');nt=mh.node_tree;nt.nodes.clear();hb=nt.nodes.new('ShaderNodeBsdfHairPrincipled');hb.parametrization='MELANIN';hb.inputs['Melanin'].default_value=.88;hb.inputs['Melanin Redness'].default_value=.35;hb.inputs['Roughness'].default_value=.32;hb.inputs['Radial Roughness'].default_value=.45;hb.inputs['Random Color'].default_value=.25;hb.inputs['Random Roughness'].default_value=.2;ou=nt.nodes.new('ShaderNodeOutputMaterial');nt.links.new(hb.outputs[0],ou.inputs[0])
hi=nt.nodes.new('ShaderNodeHairInfo');nt.links.new(hi.outputs['Random'],hb.inputs['Random'])
x,nn=semer(9000,lambda x:x[:,2]>ligne(x));NM=min(len(x),2300);x,nn=x[:NM],nn[:NM];KP=44;NB_=12
u=np.linspace(0,1,KP);PT=[]
ctr=np.array([0,-.045,1.0])
for i in range(NM):
    d=x[i]-ctr;d/=np.linalg.norm(d);av=np.clip((-.09-x[i,1])/.05,0,1);co_t=np.clip((1.02-x[i,2])/.03,0,1)
    d=d*.75+nn[i]*.35+rng.normal(0,.38,3)+np.array([0,-.35*av,-.25*av+.12]);d/=np.linalg.norm(d);L=(rng.uniform(.026,.040))*(1-.35*co_t)
    g=np.array([0,0,-1.])*rng.uniform(.005,.016)*(1+.8*av);ax=x[i]+d*L*u[:,None]+g*(u**2)[:,None]
    e1=np.cross(d,rng.normal(size=3));e1/=np.linalg.norm(e1);e2=np.cross(d,e1);tours=rng.uniform(2.2,3.6)*rng.choice([-1,1]);r0=rng.uniform(.0032,.0056);ph=rng.uniform(0,6.28);R=r0*np.clip(u*4,0,1)**.8*(1+.25*u)
    for b in range(NB_):
        q=ph+rng.normal(0,.13);rr=R*(1+rng.normal(0,.09));tt=tours*(1+rng.normal(0,.012));dec=rng.normal(0,.0005,3)+(rng.normal(0,.0025,3) if b<1 else 0)*1.
        PT.append(ax+(np.cos(q+tt*6.283*u)*rr)[:,None]*e1+(np.sin(q+tt*6.283*u)*rr)[:,None]*e2+dec*np.clip(u*3,0,1)[:,None]+rng.normal(0,.0008,3)*u[:,None]**2)
PT=np.array(PT);print('cheveux',PT.shape);meches('cheveux',PT,np.broadcast_to(.00011*(1-.5*u**3),PT.shape[:2]),mh)
# repousse courte dans le dégradé
def dg(x): h_=x[:,2]-ligne(x);k=np.clip(1+h_/.045,0,1)*(h_<.012)*(x[:,1]>-.075)*(abs(x[:,0])>.045);k=np.where(x[:,1]>0,np.clip(1+h_/.075,0,1)*(h_<.012),k);return rng.random(len(x))<k**1.5
x,nn=semer(60000,dg);x,nn=x[:14000],nn[:14000];hh=np.clip(.0012+.0045*np.clip(1+(x[:,2]-ligne(x))/.05,0,1)**2,.001,.006);d=nn*.6+rng.normal(0,.3,nn.shape)+[0,.25,-.35];d/=np.linalg.norm(d,axis=1,keepdims=True);v=np.linspace(0,1,4);S=x[:,None]+d[:,None]*(hh[:,None]*v)[...,None];print('ras',S.shape);meches('ras',S,np.broadcast_to(.00005*(1-.4*v),S.shape[:2]),mh)
