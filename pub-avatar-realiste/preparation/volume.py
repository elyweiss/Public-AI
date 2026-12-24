"""Donne du volume au dessin de l'avatar : traits adoucis, ombres fondues, lumière de salle, grain de peau et de tissu.
usage : python volume.py face.png bras-telephone.png bras-prise.png doigts.png dossier-de-sortie"""
import sys,cv2,numpy as np
from scipy.ndimage import distance_transform_edt as edt
R=np.random.default_rng(4)
flou=lambda x,s:cv2.GaussianBlur(x.astype('f4'),(0,0),s)
def volume(im,e=1.,visage=None,garde=None):
    """im : BGRA ; e : pixels par unité du dessin ; visage : zone aux traits gardés ; garde : zone laissée telle quelle (téléphone)"""
    h,w=im.shape[:2];al=im[...,3]>127;c=im[...,:3].copy();i=edt(~cv2.erode(al.astype('uint8'),np.ones((3,3))).astype(bool),return_distances=False,return_indices=True);c=c[i[0],i[1]]
    v=c.max(2).astype('f4');k=int(17*e)|1;ferme=cv2.morphologyEx(v,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(k,k)));trait=np.clip((ferme-v-28)/60,0,1)*al
    # le contour extérieur est aussi un trait
    dur=trait>.25;dur=cv2.dilate(dur.astype('uint8'),np.ones((3,3)))>0
    ok=al&~dur;j=edt(~ok,return_distances=False,return_indices=True);plat=c[j[0],j[1]]
    hsv=cv2.cvtColor(plat,cv2.COLOR_BGR2HSV);H,S,V=[hsv[...,q].astype(int) for q in range(3)]
    cl=np.full((h,w),4);cl[(V<95)]=3;cl[(V>=95)&(S>45)&((H<24)|(H>172))]=0;cl[(V>=70)&(S>90)&(H>=92)&(H<=125)]=1;cl[(V>=70)&(S>90)&(H>=36)&(H<=80)]=2;cl[~al]=9
    lisse=plat.astype('f4').copy()
    for q in range(5):
        m=(cl==q).astype('f4')
        if m.sum()<50: continue
        s=(9 if q<3 else 4)*e;b=flou(plat*m[...,None],s)/np.maximum(flou(m,s),1e-3)[...,None];lisse=np.where((cl==q)[...,None],b,lisse)
    if visage is not None: g=flou(visage,8*e)[...,None];lisse=lisse*(1-g)+(plat*.55+lisse*.45)*g
    # volumes : chaque partie est arrondie comme un cylindre
    ht=np.zeros((h,w),'f4')
    peau=cl==0
    trous=None
    if visage is not None: peau|=visage&(np.mgrid[0:h,0:w][0]>215)
    for m,r in((peau,95*e),((cl==1)|(cl==2),190*e),(cl==3,130*e),(cl==4,40*e)):
        if visage is None and r==190*e: m2=m|((np.arange(w)[None]>w-1-al[:,::-1].argmax(1)[:,None]-3)&(np.arange(h)[:,None]<520*e));m2[:,int(500*e):]=1;d=np.minimum(edt(m2)/r,1)   # la manche continue sur le torse
        else: d=np.minimum(edt(m)/r,1)
        d=np.minimum(d,1);ht=np.where(m,r*np.sqrt(np.maximum(0,1-(1-d)**2)),ht)
    if visage is not None:   # la tête : un ovale lisse, avec l'arête du nez et le menton
        y,x=np.mgrid[0:h,0:w].astype('f4');q=((x-556)/178)**2+((y-300)/215)**2;tete=230*np.sqrt(np.clip(1-q*.93,.02,1));g=np.clip(flou((peau&(y<466)&(y>90)&(q<1.05)&(x<672)).astype('f4'),9),0,1);ht=ht*(1-g)+tete*g
        bosse=lambda cx,cy,sx,sy,a,r=0:a*np.exp(-((((x-cx)*np.cos(r)+(y-cy)*np.sin(r))/sx)**2+((-(x-cx)*np.sin(r)+(y-cy)*np.cos(r))/sy)**2))
        relief=bosse(518,285,15,48,15,-.14)+bosse(526,331,20,14,14)+bosse(541,425,30,16,6)-bosse(468,262,34,20,7)-bosse(583,250,36,20,7)+bosse(455,322,30,22,5)+bosse(618,312,34,24,5);ht+=relief*g
    ht=flou(ht,7*e if visage is None else 6);gx=cv2.Sobel(ht,cv2.CV_32F,1,0,ksize=3)/8;gy=cv2.Sobel(ht,cv2.CV_32F,0,1,ksize=3)/8;gx,gy=flou(gx,3*e),flou(gy,3*e);n=1/np.sqrt(gx**2+gy**2+1);nx,ny=-gx*n,-gy*n
    l=np.array([-.42,-.5,.76]);l/=np.linalg.norm(l);dif=np.clip(nx*l[0]+ny*l[1]+n*l[2],0,1);dem=l+[0,0,1];dem/=np.linalg.norm(dem);sp=np.clip(nx*dem[0]+ny*dem[1]+n*dem[2],0,1)
    omb=.56+.56*dif
    # ombre portée par la manche et le short sur la peau
    tissu=((cl==1)|(cl==2)|(cl==3)).astype('f4');dec=int(20*e);b=flou(np.vstack([np.zeros((dec,w),'f4'),tissu[:-dec]]),13*e);zone=(cl==0)&(np.arange(h)[:,None]>(560*e if visage is not None else 0))
    omb*=1-.42*np.clip(b*1.3,0,1)*zone
    gris=lisse@np.array([.114,.587,.299],'f4');lisse=np.where((cl==0)[...,None],gris[...,None]+(lisse-gris[...,None])*.86,lisse);lisse=np.where(((cl==1)|(cl==2))[...,None],(gris[...,None]+(lisse-gris[...,None])*.74)*.94,lisse)
    if visage is not None:
        rouge=(bosse(460,335,34,20,.10)+bosse(622,325,38,22,.10)+bosse(530,336,18,10,.08))*(cl==0);lisse=lisse*(1-rouge[...,None]*np.array([1.2,.9,.1]))
        omb*=1+.10*flou((peau&(y<470)&(x<725)).astype('f4'),6)*(cl==0)
        omb*=1-(bosse(531,352,24,7,.22)+bosse(541,404,34,8,.16)+bosse(556,318,12,20,.10))*(cl==0)
    o=lisse*omb[...,None]
    teinte=np.array([1.05,1.0,.965]);o*=1+(teinte-1)*np.clip(1.1-dif,0,1)[...,None]            # ombres un peu plus froides
    o+=(np.where(cl==0,46,0)*sp**26+np.where((cl==1)|(cl==2),16,0)*sp**10+np.where(cl==3,14,0)*sp**8+np.where(cl==4,20,0)*sp**20)[...,None]*np.array([.88,.96,1])
    # grain
    b1=flou(R.normal(0,1,(h,w)),.8*e);b1/=b1.std();b2=flou(R.normal(0,1,(h,w)),7*e);b2/=b2.std();y,x=np.mgrid[0:h,0:w]/e
    o*=(1+np.where(cl==0,.012*b1+.012*b2,0)+np.where((cl==1)|(cl==2),.02*b1+.012*b2+.022*np.sin(x*2.1)*np.sin(y*2.1),0)+np.where(cl==3,.05*b1+.05*np.sin((x+y)*1.6),0))[...,None]
    # traits : fins et teintés, plus présents sur le visage et entre les doigts
    f=np.full((h,w),.5,'f4')
    if visage is not None: f=np.maximum(f,flou(visage,6*e)*.95)
    t=np.clip(trait*1.15,0,1)*f*np.clip(edt(al)/(5*e)-.6,0,1);o=o*(1-t[...,None])+(c*.75+o*.12)*t[...,None]
    if garde is not None: g=flou(garde,1.2)[...,None];o=o*(1-g)+(im[...,:3]*(.6+.36*flou(dif,20*e)[...,None]))*g
    a=im[...,3].astype('f4')/255;a=np.clip((flou(a,2.2*e)-.5)/.34,0,1)
    return np.dstack([np.clip(o,0,255).astype('uint8'),(a*255).astype('uint8')])
if __name__=='__main__':
    F,D=sys.argv[1],sys.argv[-1]+'/';f=cv2.imread(F,-1);h,w=f.shape[:2]
    # sourire effacé : la bouche est dessinée image par image
    z=f[...,:3].copy();m=np.zeros((h,w),'uint8');cv2.ellipse(m,(541,369),(72,17),-10,0,360,255,-1);z=cv2.inpaint(z,m,9,cv2.INPAINT_TELEA);f[...,:3]=np.where(m[...,None]>0,z,f[...,:3])
    f[925:975,846:868,3]=0;f[925:975,296:306,3]=0   # restes de blanc sous les bras
    vis=np.zeros((h,w),bool);vis[200:470,400:705]=1
    yeux=np.zeros((h,w),'uint8');cv2.ellipse(yeux,(469,272),(28,17),-7,0,360,1,-1);cv2.ellipse(yeux,(582,258),(32,17),1,0,360,1,-1)
    o=volume(f,1.,vis,yeux);cv2.imwrite(D+'face.png',o)
    # bras levé, 2 pixels par unité ; les doigts reçoivent la même lumière que la main
    t,p,d=[cv2.imread(q,-1) for q in sys.argv[2:5]];hsv=cv2.cvtColor(t[...,:3],cv2.COLOR_BGR2HSV);tel=((hsv[...,0]>28)&(hsv[...,0]<48)&(hsv[...,1]>110)).astype('uint8');tel=cv2.morphologyEx(tel,cv2.MORPH_CLOSE,np.ones((61,61)));tel[700:]=0;tel[:,470:]=0
    tel=cv2.dilate(tel,np.ones((13,13)))*(d[...,3]<128)*(t[...,3]>60)
    pm=volume(p,2.);cv2.imwrite(D+'bras-prise.png',pm);tm=volume(t,2.,garde=tel.astype('uint8'));cv2.imwrite(D+'bras-telephone.png',tm)
    pm[...,3]=np.minimum(pm[...,3],d[...,3]);cv2.imwrite(D+'bras-doigts.png',pm)
