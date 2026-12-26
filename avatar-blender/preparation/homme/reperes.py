"""Repères du visage (mediapipe). python reperes.py sortie.npz nom:image[:x,y,largeur] ... ; fl.task = face_landmarker de Google."""
import sys,numpy as np,mediapipe as mp
from PIL import Image
from mediapipe.tasks.python import vision,BaseOptions
d=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='fl.task'),num_faces=1,min_face_detection_confidence=.2,min_face_presence_confidence=.2))
out={}
def det(im):
    r=d.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(im)))
    if not r.face_landmarks: return None
    return np.array([[p.x*im.shape[1],p.y*im.shape[0],p.z*im.shape[1]] for p in r.face_landmarks[0]])
for a in sys.argv[2:]:
    n,f,*c=a.split(':'); im=Image.open(f).convert('RGB'); x0=y0=0;s=1
    if c: x0,y0,w=map(int,c[0].split(',')); s=1024/w; im=im.crop((x0,y0,x0+w,y0+w)).resize((1024,1024),3)
    q=det(np.array(im)); print(n,None if q is None else (q.min(0),q.max(0)))
    if q is not None: out[n]=q/s+[x0,y0,0]
np.savez(sys.argv[1],**out)
