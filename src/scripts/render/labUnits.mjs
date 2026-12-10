// Échelles du laboratoire, à part pour être partagées sans boucle d'imports : labLayout.mjs (le plan de la
// salle) et l'aile des équipements (render/equipment/layout.mjs) en ont besoin, et le plan de la salle lit
// lui-même les fiches de l'aile (labLook.mjs). labLayout.mjs les réexporte.

/** Échelle de la topologie dans la salle : 1 unité de la scène = 50 cm (voir lab.mjs). */
export const LAB_SCALE = 0.5;
/** Hauteur d'un emplacement « U » de baie dans la salle (m) : un équipement 1U y fait 10 cm. */
export const RACK_UNIT = 0.1;
