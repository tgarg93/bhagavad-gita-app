// Circular headshot art for the god family map (the `f-faces-map` closing figure
// of the "The Gods" chapter). Keyed by deity id. Only the ids present here render
// a face; anything absent falls back to a monogram disc in the figure, so the map
// ships and reads correctly before every portrait exists.
//
// Today these reuse the deity COVER art — the only deity raster in the app. When
// dedicated portrait crops are commissioned (see docs/dharma-illustration-spec.md),
// swap the require paths here and add the missing ids (vishnu, saraswati, lakshmi,
// sita, lakshmana); no other file changes.
export const DEITY_PORTRAITS: Record<string, number> = {
  brahma: require('../../assets/images/covers/brahma-cover.jpg'),
  shiva: require('../../assets/images/covers/shiva-cover.jpg'),
  ganesha: require('../../assets/images/covers/ganesha-cover.jpg'),
  rama: require('../../assets/images/covers/rama-cover.jpg'),
  krishna: require('../../assets/images/covers/krishna-cover.jpg'),
  hanuman: require('../../assets/images/covers/hanuman-cover.jpg'),
  // The Goddess: the chapter teaches Parvati = Durga = Kali as one, and Durga is
  // the only Goddess with art — so she is the face of the Parvati node.
  durga: require('../../assets/images/covers/durga-cover.jpg'),
};

// Returns the require()'d asset for a deity id, or null when there is no art yet
// (the figure then draws a monogram placeholder).
export function getDeityPortrait(id: string): number | null {
  return DEITY_PORTRAITS[id] ?? null;
}
