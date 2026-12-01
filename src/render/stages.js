/**
 * Pipeline stages of the display, as shown in the paper (FaceMaterial `stage` uniform).
 * Switch from the GUI (*pipeline stage*), the number keys 1–4 (desktop), or a figure preset.
 * XR: the stage is kept when entering VR; there is no in-VR switch.
 */
export const STAGES = [
	{ id: "raw", value: 0, key: "1", label: "1 · raw face frames", paper: "§4 (before filtering)", slides: "15" },
	{ id: "filtered", value: 1, key: "2", label: "2 · filtered (Eq. 5)", paper: "§4.1, Eq. (5)", slides: "16–19" },
	{ id: "embedded", value: 2, key: "3", label: "3 · filtered + depth embedding (Eq. 6)", paper: "§4.2, Eq. (6)", slides: "20–21" },
	{ id: "positions", value: 3, key: "4", label: "4 · reconstructed positions (debug)", paper: "§4.1, p_m of Eq. (5)", slides: "18" },
];

export const stageById = (id) => STAGES.find((s) => s.id === id) ?? STAGES[2];
