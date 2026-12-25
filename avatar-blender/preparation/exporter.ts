// Exporte l'avatar three.js « Yellosco » (dossier src/ d'avatar-yellosco) vers avatar.json, lu par construire.py.
// À assembler avec esbuild puis à ouvrir dans Chromium : window.faire() renvoie le contenu du fichier.
// Dans src/avatar/corps.ts, porter N de 120000 à 400000 : le maillage est plus fin qu'à l'origine.
import * as THREE from 'three';
import {Avatar, EXPR, COULEURS, melExpr, type Main, type Pose, type V, type Expr} from './src/avatar/Avatar';
const S=0.17,Y=1.44,A=48*Math.PI/180;
const bras=(g:number):Main=>{const d:V=[g*Math.cos(A),-Math.sin(A),0];return {p:[g*S+d[0]*0.664,Y+d[1]*0.664,0.005],f:[d[0],d[1],0.05],n:[-g*Math.sin(A)*0.8,-Math.cos(A)*0.8,-0.1],c:[0.12,0.13,0.14,0.16],pouce:[0.75,0.75,0.12],coude:[g*0.2,-0.2,-1]};};
const pose:Pose={hanche:[0,0.85,0],buste:[0,Y,0],tourne:0,pieds:[[-0.13,0,0],[0.13,0,0]],orteils:[[-0.03,0,0.17],[0.03,0,0.17]],genoux:[0,0,1],tete:[0,1.85,0.03],rot:[0,0,0],d:bras(-1),g:bras(1)};
const b64=(a:ArrayBufferView)=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s);};
(window as any).faire=()=>{
 const a=new Avatar({},0.0068);const A2=a as any;
 a.maj(pose,EXPR.neutre,[[-0.95,-0.03,-0.4],[0.95,1.8,0.5]]);a.groupe.updateMatrixWorld(true);
 const out:any={mailles:[],repere:{}};
 const nv=(()=>{const g=A2.peau.geo;let m=0;const ix=g.index.array;for(let i=0;i<g.drawRange.count;i++)m=Math.max(m,ix[i]);return m+1;})();
 const corps=a.groupe.children[0] as THREE.Mesh;let n=0;
 a.groupe.traverse(o=>{const m=o as THREE.InstancedMesh;if(!m.isMesh)return;let nom='m'+(n++);const g=m.geometry,mt:any=m.material;
  const tete=(()=>{let p:any=m;while(p){if(p===a.tete.groupe)return true;p=p.parent;}return false;})();
  let P=g.attributes.position.array as Float32Array,I=g.index?g.index.array:null as any;const at:any={};
  if(m===corps){nom='corps';P=P.slice(0,nv*3);I=I.slice(0,g.drawRange.count);at.zone=g.attributes.zone.array.slice(0,nv*4);at.loc=g.attributes.loc.array.slice(0,nv*4);at.bras=g.attributes.bras.array.slice(0,nv);}
  if(!I)I=Uint32Array.from({length:P.length/3},(_,i)=>i);
  if(m===a.tete.mesh){nom='tete';at.dir=g.attributes.dir.array;at.uv=g.attributes.uv.array;}
  const v=new THREE.Vector3();const K=m.isInstancedMesh?m.count:1,np=P.length/3,Q=new Float32Array(np*3*K),J=new Uint32Array(I.length*K),C=m.isInstancedMesh?new Float32Array(np*3*K):null;const M=new THREE.Matrix4(),c=new THREE.Color();
  for(let k=0;k<K;k++){if(m.isInstancedMesh){m.getMatrixAt(k,M);M.premultiply(m.matrixWorld);m.getColorAt(k,c);}else M.copy(m.matrixWorld);
   for(let i=0;i<np;i++){v.fromArray(P as any,i*3).applyMatrix4(M).toArray(Q,(k*np+i)*3);if(C)c.toArray(C,(k*np+i)*3);}for(let i=0;i<I.length;i++)J[k*I.length+i]=I[i]+k*np;}
  if(C)at.col=C;
  const d:any={nom,tete,pos:b64(Q),idx:b64(new Uint32Array(J)),mat:{c:mt.color.toArray(),r:mt.roughness,m:mt.metalness,o:mt.transparent?mt.opacity:1}};
  for(const k in at)d['a_'+k]=b64(new Float32Array(at[k]));out.mailles.push(d);});
 out.motifs=a.corps.motifs;out.pose=pose;out.couleurs=COULEURS;
 const os=(o:any)=>[Array.from(o.slice(0,3)),[o[0]+o[3],o[1]+o[4],o[2]+o[5]]];
 out.os={bras:a.corps.bras.map(b=>({haut:os(b.haut),bas:os(b.bas),doigts:b.doigts.map(os)})),jambes:a.corps.jambes.map(os),tronc:a.corps.trunk.map(os)};
 const png=(t:any)=>(t.image as HTMLCanvasElement).toDataURL('image/png');out.images={devant:png(A2.u.tD.value),logo:png(A2.u.tL.value)};
 // visages : expression x ouverture de bouche x paupières
 const f=(e:Expr)=>{a.tete.dessiner(e);return ((a.tete as any).c as HTMLCanvasElement).toDataURL('image/png');};
 for(const [nom,e] of Object.entries({neutre:EXPR.neutre,content:EXPR.content,etonne:EXPR.etonne,concentre:EXPR.concentre}))for(let b=0;b<4;b++)for(const [q,o] of [['o',1],['m',0.45],['f',0.1]] as const)
  out.images[`visage-${nom}-${b}${q}`]=f({...e,oeil:e.oeil*o,ouvre:Math.max(e.ouvre,b/3*0.62),large:e.large+(b?0.02:0)});
 out.images['visage-ravi-0o']=f(EXPR.ravi);
 // peau de la tête en longitude/latitude : dégradé des cheveux, joues
 return out;};
