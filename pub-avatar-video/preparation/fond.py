"""Met les décors au format 1080x1920, vers dec/."""
from plates import *
def fond(n,S,x0,top):
    p=cv2.imread(f'pl/{n}.png');w=int(round(1080/S));x0=max(0,min(1078-w,x0))
    h=round(606*S);c=cv2.resize(p[:,x0:x0+w],(1080,h),interpolation=cv2.INTER_CUBIC);c=cv2.GaussianBlur(c,(0,0),1.1) if n!='call' and n!='press' else c
    bas=max(0,1920-top-h);y0=0
    g=cv2.copyMakeBorder(c,min(top,h-1),min(bas,h-1),0,0,cv2.BORDER_REFLECT_101);g=cv2.copyMakeBorder(g,max(0,top-h+1),max(0,bas-h+1),0,0,cv2.BORDER_REPLICATE)[:1920]
    q=cv2.resize(cv2.GaussianBlur(cv2.resize(g,(270,480),interpolation=cv2.INTER_AREA),(0,0),9,borderType=cv2.BORDER_REPLICATE),(1080,1920),interpolation=cv2.INTER_CUBIC)
    y=np.arange(1920);a=np.clip(np.maximum((top+70-y)/110.,(y-(top+h-70))/110.),0,1);a=(a*a*(3-2*a))[:,None,None]
    o=(g*(1-a)+q*a).astype('uint8');cv2.imwrite(f'dec/{n}.jpg',o,[1,93]);return o
r=[fond('snap',1.55,266,520),fond('press',1.7,90,520),fond('call',1.7,215,520),fond('det',1.75,215,577),fond('carry',1.75,240,520)]
# plateau de la table, devant l'avatar : coin en (260,373) et bords dans l'image d'origine
o=r[3];S=1.75;P=[(0-215,388),(260-215,373),(1078-215,462)];P=[(x*S,y*S+577) for x,y in P];m=np.zeros((1920,1080),'uint8');cv2.fillPoly(m,[np.array(P+[(1700,1920),(-400,1920)],'int32')],255);cv2.imwrite('dec/table.png',np.dstack([o,cv2.GaussianBlur(m,(0,0),1.5)]));print(P)
cv2.imwrite('fond.jpg',cv2.resize(np.hstack(r),None,fx=.36,fy=.36,interpolation=3))
