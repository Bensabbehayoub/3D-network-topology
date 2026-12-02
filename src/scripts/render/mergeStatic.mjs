// Fusion des pièces fixes d'un objet 3D en un maillage par matériau (moins d'appels de dessin).
//
// Utilisée pour chaque modèle d'équipement (deviceModels.mjs) et pour la salle du laboratoire
// (lab.mjs) : un équipement compte une vingtaine de pièces, la salle plusieurs milliers.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.mjs';

/**
 * Fusionne les pièces FIXES d'un groupe qui partagent un matériau en un seul maillage : une
 * baie, un bureau ou un mur comptent des dizaines de pièces, la salle entière plusieurs
 * milliers d'appels de dessin sans cette étape (une centaine après). Sont laissés tels quels :
 * les objets qui portent userData.kind (sol à viser, modèles de l'étagère) et leurs enfants,
 * ceux marqués userData.keep (tableau blanc redessiné), les objets transparents et instanciés.
 * @returns {THREE.Mesh[]} les maillages fusionnés ajoutés à `root` (à libérer avec dispose())
 */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const buckets = new Map(); // matériau -> géométries dans le repère de root
  const merged = [];
  const absorbed = [];
  root.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.userData.kind || object.userData.keep) return;
    const material = object.material;
    if (!material || Array.isArray(material) || material.transparent) return;
    for (let parent = object.parent; parent && parent !== root; parent = parent.parent) {
      if (parent.userData && (parent.userData.kind || parent.userData.keep)) return;
    }
    const source = object.geometry;
    if (!source.attributes.uv || !source.attributes.normal) return;
    const geometry = new THREE.BufferGeometry();
    if (source.index) geometry.setIndex(source.index.clone());
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, source.attributes[name].clone());
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(geometry);
    absorbed.push(object);
  });
  for (const object of absorbed) object.parent.remove(object);
  for (const [material, list] of buckets) {
    // Géométries indexées (boîtes) et non indexées (extrusions arrondies) : on aligne tout sur
    // la forme non indexée quand le mélange existe, sinon la fusion est impossible.
    const mixed = list.some((g) => !g.index) && list.some((g) => g.index);
    const geometries = mixed ? list.map((g) => (g.index ? g.toNonIndexed() : g)) : list;
    if (mixed) for (const g of list) if (g.index) g.dispose();
    const geometry = mergeGeometries(geometries, false);
    for (const part of geometries) part.dispose();
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.merged = true;
    root.add(mesh);
    merged.push(mesh);
  }
  return merged;
}

/**
 * Fusionne les InstancedMesh FIXES d'un groupe qui partagent la même géométrie et le même matériau en un
 * seul : les voyants, prises et modules d'une soixantaine d'équipements (salle des équipements) passent
 * de plusieurs centaines d'appels de dessin à une vingtaine. Les matrices sont recalculées dans le
 * repère de `root`, les couleurs par instance sont conservées (blanc si l'original n'en avait pas).
 * À appeler pour un décor qui ne bouge plus : les voyants animés (portLeds.mjs) ne doivent pas passer par là.
 * Les objets marqués userData.keep sont laissés tels quels.
 * @returns {THREE.InstancedMesh[]} les maillages créés (à libérer avec dispose() : leurs géométries sont partagées, pas à libérer)
 */
export function mergeInstances(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const buckets = new Map();
  root.traverse((object) => {
    if (!object.isInstancedMesh || object.userData.keep || Array.isArray(object.material) || object.material.transparent) return;
    const key = `${object.geometry.uuid}|${object.material.uuid}`;
    if (!buckets.has(key)) buckets.set(key, { geometry: object.geometry, material: object.material, meshes: [] });
    buckets.get(key).meshes.push(object);
  });
  const created = [];
  const local = new THREE.Matrix4();
  const color = new THREE.Color();
  for (const { geometry, material, meshes } of buckets.values()) {
    const count = meshes.reduce((sum, mesh) => sum + mesh.count, 0);
    const colored = meshes.some((mesh) => mesh.instanceColor);
    const merged = new THREE.InstancedMesh(geometry, material, count);
    let index = 0;
    for (const mesh of meshes) {
      const toRoot = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, local);
        merged.setMatrixAt(index, local.premultiply(toRoot));
        if (colored) {
          if (mesh.instanceColor) mesh.getColorAt(i, color); else color.set(0xffffff);
          merged.setColorAt(index, color);
        }
        index += 1;
      }
    }
    merged.instanceMatrix.needsUpdate = true;
    if (merged.instanceColor) merged.instanceColor.needsUpdate = true;
    merged.computeBoundingSphere();
    merged.castShadow = false; // des milliers de petites pièces : l'ombre de contact et celle des boîtiers suffisent
    merged.receiveShadow = true;
    merged.raycast = () => {}; // décor : la visée passe par des volumes invisibles
    merged.userData.merged = true;
    for (const mesh of meshes) mesh.parent.remove(mesh);
    root.add(merged);
    created.push(merged);
  }
  return created;
}
