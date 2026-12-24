"""Segmentation (EfficientSAM)."""
import numpy as np,cv2,onnxruntime as o
E_=o.InferenceSession('sam/enc.onnx');D_=o.InferenceSession('sam/dec.onnx');_c={}
def seg(im,pts,neg=(),box=None,key=None):
    """im : BGR ; pts/neg : points ; renvoie un masque booléen"""
    k=key or id(im)
    if k not in _c: _c[k]=E_.run(None,{'batched_images':(im[...,::-1].transpose(2,0,1)[None]/255).astype('float32')})[0]
    P=list(pts)+list(neg);L=[1]*len(pts)+[0]*len(neg)
    if box: P+=[box[:2],box[2:]];L+=[2,3]
    m,i,_=D_.run(None,{'image_embeddings':_c[k],'batched_point_coords':np.array([[P]],'float32'),'batched_point_labels':np.array([[L]],'float32'),'orig_im_size':np.array(im.shape[:2],'int64')})
    return m[0,0]>0,i[0,0]
