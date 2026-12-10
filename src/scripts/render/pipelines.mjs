// Programmes de dessin (pipelines WebGPU) préparés sans figer l'image.
//
// Sur Windows, Chrome traduit chaque programme de dessin pour Direct3D : une à plusieurs secondes pour
// un matériau éclairé. Three.js les crée par défaut avec GPUDevice.createRenderPipeline() au premier
// affichage d'un matériau : l'image attend la fin de la traduction (gels de 0,5 à 6 s mesurés au
// démarrage et à l'entrée dans une salle de l'aile). Deux fonctions de WebGPU et de Three.js l'évitent :
//   - asyncPipelines : chaque programme passe par GPUDevice.createRenderPipelineAsync() ; l'objet
//     s'affiche dès que son programme est prêt (Three.js ne dessine pas un objet dont le programme est
//     en préparation), le reste de l'image continue ;
//   - precompile : renderer.compileAsync() prépare d'avance les programmes et les tampons d'un groupe
//     (une salle tout juste construite, encore cachée), avant que Steve y entre.

/**
 * Passe de dessin unique, dont le résultat est gardé : elle doit tout dessiner du premier coup, donc
 * attendre ses programmes. C'est le calcul de l'éclairage d'ambiance (PMREM : Three.js nomme ses
 * matériaux « PMREM_… ») ; sans lui, la carte d'environnement resterait noire et la salle sombre.
 */
export const mustWait = (renderObject) => {
  const material = renderObject && renderObject.material;
  return !!(material && typeof material.name === 'string' && material.name.startsWith('PMREM'));
};

/**
 * Les créations de programmes de dessin deviennent asynchrones (patron Adapter sur le moteur WebGPU de
 * Three.js : `promises` est la liste que compileAsync() fournit ; ici, une liste que personne n'attend),
 * sauf pour les passes uniques (mustWait). Les passes répétées à chaque image (écran, casque, ombres,
 * caméras de surveillance) dessinent l'objet dès que son programme est prêt. Retourne vrai si le moteur a été adapté.
 */
export function asyncPipelines(renderer) {
  const backend = renderer && renderer.backend;
  if (!backend || typeof backend.createRenderPipeline !== 'function' || backend.asyncPipelines) return false;
  const create = backend.createRenderPipeline.bind(backend);
  backend.createRenderPipeline = (renderObject, promises) => create(renderObject, promises || (mustWait(renderObject) ? null : []));
  backend.asyncPipelines = true;
  return true;
}

/**
 * Prépare en arrière-plan (renderer.compileAsync) les programmes de dessin et les tampons de `object`,
 * même caché ou hors du champ de la caméra : compileAsync ne voit que ce qui est visible et dans le
 * champ, on rend donc le groupe visible et on coupe l'élimination hors champ le temps de la passe
 * de préparation (synchrone), puis on rétablit tout. `scene` : la scène où l'objet sera dessiné (ses
 * lumières font partie des programmes). Ne rejette jamais.
 * @returns {Promise<boolean>} vrai si la préparation a eu lieu
 */
export function precompile(renderer, object, camera, scene) {
  if (!renderer || typeof renderer.compileAsync !== 'function' || !object || !camera) return Promise.resolve(false);
  const wasVisible = object.visible;
  const culled = [];
  object.visible = true;
  object.traverse((child) => { if (child.frustumCulled) { culled.push(child); child.frustumCulled = false; } });
  let pending;
  try {
    pending = renderer.compileAsync(object, camera, scene || null);
  } catch (error) {
    pending = Promise.reject(error);
  } finally {
    object.visible = wasVisible;
    for (const child of culled) child.frustumCulled = true;
  }
  return Promise.resolve(pending).then(() => true, (error) => {
    console.warn('[rendu] préparation des programmes de dessin impossible', error && error.message ? error.message : error);
    return false;
  });
}
