"""Lit les données MakeHuman (CC0) du paquet npm ara3d-data 1.4.0 ; MAKEHUMAN = son dossier package/assets."""
import gzip,json,os,numpy as np
def lire(f):
    b=gzip.open(f).read(); n=int.from_bytes(b[4:8],'little'); h=json.loads(b[8:8+n]); o=8+n
    T={'Uint32Array':'u4','Float32Array':'f4','Uint8Array':'u1','Uint16Array':'u2','Int16Array':'i2','Int32Array':'i4','Int8Array':'i1'}
    o+=(-o)%4 if (len(b)-o)!=max(a['offset']+a['length']*np.dtype(T[a['type']]).itemsize for a in h['arrays']) else 0
    return h['meta'],{a['name']:np.frombuffer(b,T[a['type']],a['length'],o+a['offset']) for a in h['arrays']}
A=os.path.join(os.environ['MAKEHUMAN'],'')
B=np.array([[1,0,0],[0,0,-1],[0,1,0]],float)
mb,ab=lire(A+'base.pack'); mt,at=lire(A+'targets.pack'); T=mt['targets']
i16=lambda l,h:(l.astype('i4')|(h.astype('i4')<<8)).astype('u2').astype('i2')
D=np.stack([i16(at[c+'lo'],at[c+'hi']) for c in 'xyz'],1); IX=np.empty_like(at['idx'],'i8')
D=D.astype('i4')
for k,(o,n,s) in T.items(): D[o:o+n]=np.cumsum(D[o:o+n],0).astype('u2').astype('i2')
for k,(o,n,s) in T.items(): IX[o:o+n]=np.cumsum(at['idx'][o:o+n].astype('i8'))
def cible(k):
    o,n,s=T[k]; return IX[o:o+n],D[o:o+n]*s
P0=ab['positions'].reshape(-1,3).astype(float)
F=ab['faceVerts'].reshape(-1,4).astype(int); FU=ab['faceUVs'].reshape(-1,4).astype(int); UV=ab['uvs'].reshape(-1,2)
def forme(w):
    P=P0.copy()
    for k,x in w.items():
        i,d=cible(k); np.add.at(P,i,d*x)
    return P
def macro(muscle,poids,haut,ideal,eth):
    """muscle, poids, haut, ideal de -1 a 1"""
    w={'macrodetails/%s-male-young'%k:v for k,v in eth.items()}
    lv=lambda x,n:{'average'+n:1-abs(x),('max' if x>0 else 'min')+n:abs(x)}
    for a,x in lv(muscle,'muscle').items():
        for b,y in lv(poids,'weight').items():
            q=x*y
            if q<=0: continue
            w[f'macrodetails/universal-male-young-{a}-{b}']=q
            w[f'macrodetails/height/male-young-{a}-{b}-{"max" if haut>0 else "min"}height']=q*abs(haut)
            w[f'macrodetails/proportions/male-young-{a}-{b}-{"ideal" if ideal>0 else "uncommon"}proportions']=q*abs(ideal)
    return {k:v for k,v in w.items() if v and k in T}
def joints(P): return {k:P[v].mean(0) for k,v in mb['joints'].items()}
if __name__=='__main__':  # corps neutre, athlétique
    np.savez('neutre.npz',P=forme(macro(.75,-.25,.15,1,{'african':.5,'caucasian':.5}))@B.T*.1)
