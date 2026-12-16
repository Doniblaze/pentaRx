// Only these codes can reach the farmer. Free-form model text is never displayed.
export const photoIssues = {
  no_chicken: 'No real chicken was visible. Try a photo of one chicken in the pen.',
  too_far: 'Move closer so one chicken fills most of the frame.',
  obscured: 'Photograph the whole chicken, including its head, wings and feet.',
  crowded: 'Focus on one chicken, with space between it and the other birds.',
  lighting: 'Try even daylight so the bird is easy to see without heavy shadows.',
  blurry: 'Hold the phone steady and wait for the bird to come into focus.',
  uncertain: 'Try a sharper side view of one chicken in good light.',
};

export const visibleSigns = {
  swollen_face: 'Swelling around the face or eyes',
  discharge: 'Discharge around the eyes or nostrils',
  discolored_comb: 'Unusual discoloration of the comb or wattles',
  drooping_wing: 'A wing hanging unusually low',
  unusual_posture: 'An unusual head or body position',
  ruffled_feathers: 'Markedly ruffled feathers',
  open_beak: 'An open beak with the neck stretched out',
  injury: 'A visible wound or injury',
  swollen_leg: 'Swelling of a leg or foot',
};

export type Screening = {
  view: 'clear' | keyof typeof photoIssues;
  signs: (keyof typeof visibleSigns)[];
};

export function isScreening(value: unknown): value is Screening {
  if (!value || typeof value !== 'object' || !('view' in value) || !('signs' in value)) return false;
  const { view, signs } = value;
  return Object.keys(value).length === 2 &&
    typeof view === 'string' && (view === 'clear' || Object.hasOwn(photoIssues, view)) &&
    Array.isArray(signs) && (view === 'clear' || signs.length === 0) &&
    signs.every(sign => typeof sign === 'string' && Object.hasOwn(visibleSigns, sign)) &&
    new Set(signs).size === signs.length;
}
