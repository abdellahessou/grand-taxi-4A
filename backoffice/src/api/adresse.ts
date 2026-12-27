/** Route avec ses filtres encodés ; sans filtre, la route seule. */
export function adresse(chemin: string, filtres: Record<string, string>): string {
  const p = new URLSearchParams(filtres).toString();
  return p ? `${chemin}?${p}` : chemin;
}
