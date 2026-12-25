# tee-shirt ample et jogging resserré aux chevilles ; les plis viennent de la simulation (rendre.py)
import json
def noter(o,**k): o['tissu']=json.dumps(k)
B4=bord(Fn,len(V));B4.sort(key=lambda b:V[b][:,2].mean());bas,col=B4[0],B4[-1];ma=B4[1:3]
ax=np.array([0,-.02]);zt=np.clip((1.42-V[:,2])/.18,0,1)[:,None]*np.clip((.215-abs(V[:,0]))/.04,0,1)[:,None]
V=V.copy();V[:,:2]=ax+(V[:,:2]-ax)*(1+.055*zt);V[:,2]-=.035*np.clip((1.25-V[:,2])/.25,0,1)
o=obj('tshirt',V,Fn);dc=dist(V,col);do=np.minimum(dist(V,bas),np.minimum(dist(V,ma[0]),dist(V,ma[1])));ang=np.arctan2(V[:,0],-(V[:,1]+.02))
attribut(o,'repos',V);attribut(o,'ourlet',np.where(dc<do,dc,do));attribut(o,'cote',np.clip((.019-dc)/.002,0,1));attribut(o,'tour',ang*210)
mt=tissu('tshirt',lin('#c8202b'),2600.);NV=np.empty(len(V)*3,'f4');o.data.vertices.foreach_get('normal',NV);NV=NV.reshape(-1,3)
logo(mt,o,V,(0,1.375),.32,.32/4,(NV[:,1]<-.05)&(abs(V[:,0])<.25),img('logo.png'));o.data.materials.append(mt.m);lier(o,W)
# laisse : liberté de chaque point autour de sa place ; épais : distance minimale à la peau
et_=np.clip(abs(V[:,0])-.20,0,None);la=np.interp(dc,[0,.03,.12,.30,.55],[.002,.005,.016,.05,.085]);la=np.where(et_>0,np.minimum(la,.012+et_*.25),la);attribut(o,'laisse',la);attribut(o,'epais',np.interp(V[:,2],[1.08,1.16],[.012,.005]))
noter(o,pli=.006,biais=.01,frot=.3,ample=1.03)
Bj=bord(Fj,len(Vj));Bj.sort(key=lambda b:Vj[b][:,2].mean());ch=Bj[:2];ta=Bj[2]
OSD={n:(a,b) for n,a,b,p in OS};Vj=Vj.copy()
for s,sg in (('G',1),('D',-1)):
    i=np.where((Vj[:,0]*sg>0)&(Vj[:,2]<.52))[0];a,b=OSD['mollet'+s];k=(a[2]-Vj[i,2])/(a[2]-b[2]);c=(a+(b-a)*k[:,None])[:,:2]+[0,.012];q=Vj[i,:2]-c;r=np.linalg.norm(q,axis=1);lim=np.interp(Vj[i,2],[.08,.15,.17,.35,.52],[.054,.054,.075,.092,.12]);r2=np.where(r>lim*.8,lim*.8+(lim*.2)*np.tanh((r-lim*.8)/(lim*.2)),r);Vj[i,:2]=c+q/r[:,None]*np.maximum(r2,lim*.92*(Vj[i,2]<.16))[:,None]
o=obj('jogging',Vj,Fj);dh=np.minimum(dist(Vj,ch[0]),dist(Vj,ch[1]));cx=np.where(Vj[:,0]>0,OSD['mollet'+'G'][1][0],OSD['mollet'+'D'][1][0]);attribut(o,'repos',Vj);attribut(o,'ourlet',np.where(dh<.09,dh-.042,1.));attribut(o,'cote',np.clip((.06-dh)/.003,0,1));attribut(o,'tour',np.arctan2(Vj[:,0]-cx,Vj[:,1])*60)
mj=tissu('jogging',[.006,.006,.007],2200.);NV=np.empty(len(Vj)*3,'f4');o.data.vertices.foreach_get('normal',NV);NV=NV.reshape(-1,3)
et=img('etiquette.png')
logo(mj,o,Vj,(.135,.905),.074,.0185,(NV[:,1]<-.1)&(Vj[:,0]>.05),et);o.data.materials.append(mj.m);lier(o,Wj)
dt=dist(Vj,ta);attribut(o,'laisse',np.minimum(np.interp(dt,[0,.05,.25],[0,.003,.035]),np.interp(dh,[0,.055,.12],[0,.002,.04])));attribut(o,'epais',np.full(len(Vj),.004))
noter(o,pli=.03,biais=.03,frot=.3,ample=1.02)
