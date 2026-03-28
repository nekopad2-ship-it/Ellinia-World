export const locationEnemyPools: Record<string, string[]> = {
  "henesys-outskirts": ["orange-mushroom", "pig", "ribbon-pig"],
  "loc-henesys-forest-margin": ["orange-mushroom", "pig"],
  "loc-henesys-eastern-fields": ["pig", "ribbon-pig"],
  "loc-nautilus-breakwater": ["blue-snail"],
  "loc-perion-ridge": ["dark-stump"]
};

export function pickRandom<T>(items: T[], count: number): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}
