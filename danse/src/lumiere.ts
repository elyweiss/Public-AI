import * as THREE from 'three';
/** Lumière d'ambiance d'une cour en plein jour : ciel clair, sable qui renvoie une teinte chaude. */
export const ambiance = (r: THREE.WebGLRenderer) => {
	const s = new THREE.Scene(); s.background = new THREE.Color(0x9aa2a8); const b = (x: number, y: number, z: number, w: number, h: number, c: number, i: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
	b(-6, 5, 5, 6, 5, 0xffe8cc, 2.6); b(6, 4, 4, 4, 6, 0xffffff, 1.1); b(0, 8, 0, 10, 10, 0xe8f0ff, 1.0); b(0, 2, -8, 16, 6, 0xffe6c4, 1.1); b(0, -5, 0, 16, 16, 0xb06a3a, 0.55);
	return new THREE.PMREMGenerator(r).fromScene(s, 0.05).texture;
};
