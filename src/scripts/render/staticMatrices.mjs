// Matrices figées pour le décor immobile (salles de l'aile, couloir, coque et meubles du labo).
//
// Par défaut, Three.js recalcule à CHAQUE image la matrice de chaque objet (matrixAutoUpdate) ; et comme
// updateMatrix() marque l'objet « à mettre à jour », sa matrice monde et celles de TOUS ses descendants sont
// recalculées aussi. La scène elle-même étant dans ce cas, les ~4 500 objets du labo et de l'aile
// (dont 3 900 dans des salles cachées) recalculaient leurs matrices à chaque image : environ un quart du
// temps de calcul, pour des objets qui ne bougent jamais.
//
// Un objet figé (matrixAutoUpdate = false) garde sa matrice ; il n'oblige plus ses descendants à recalculer.
// Un objet ajouté plus tard dans un groupe figé (caméra de surveillance, objet tenu) reste automatique : il
// se met à jour tout seul, à partir de la matrice monde (juste) de son parent.

/**
 * Calcule une dernière fois les matrices de `root` et de tout ce qu'il contient, puis les fige.
 * À appeler quand le groupe est en place (après sa construction et son positionnement).
 * Pour déplacer ensuite un objet figé : changer sa position, puis appeler moved(objet).
 * @returns {Object3D} root
 */
export function freezeMatrices(root) {
  if (!root) return root;
  root.updateWorldMatrix(true, true); // parents, l'objet et ses descendants, avec les réglages actuels
  root.traverse((object) => {
    object.matrixAutoUpdate = false;
    object.matrixWorldNeedsUpdate = false;
  });
  return root;
}

/**
 * Un objet figé vient d'être déplacé (position, rotation ou échelle) : sa matrice, sa matrice monde et
 * celles de tous ses descendants sont recalculées TOUT DE SUITE. (Compter sur l'indicateur
 * matrixWorldNeedsUpdate pour la prochaine image ne suffit pas : un getWorldPosition() sur un descendant
 * recalcule les parents et efface cet indicateur sans mettre à jour les autres descendants.)
 */
export function moved(object) {
  if (!object) return object;
  object.updateMatrix();
  object.updateWorldMatrix(true, true);
  return object;
}
