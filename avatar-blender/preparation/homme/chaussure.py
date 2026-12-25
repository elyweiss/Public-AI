"""Basket blanche sans marque, à partir d'une texture MakeHuman."""
from corps import A
import cv2,numpy as np
im=cv2.imread(A+'textures/outfit_shoes06.jpg').astype('f4');s=im.shape[0]/900
m=np.zeros(im.shape[:2],'u1')
for x,y,w,h in ((410,712,48,34),(405,345,115,75)): cv2.rectangle(m,(int(x*s),int(y*s)),(int((x+w)*s),int((y+h)*s)),255,-1)
im=cv2.inpaint(im.astype('u1'),m,7,cv2.INPAINT_TELEA).astype('f4')
g=np.maximum(im.max(2),1);ok=(g>14).astype('f4');lo=cv2.GaussianBlur(g*ok,(0,0),14*s)/np.maximum(cv2.GaussianBlur(ok,(0,0),14*s),.02)
d=np.clip(g/np.maximum(lo,8),.35,1.6);v=np.clip(226*d**.38,0,245)
o=np.stack([v*.985,v*.992,v],2);cv2.imwrite('basket.png',o.clip(0,255).astype('u1'))
