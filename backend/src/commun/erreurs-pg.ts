/** Codes SQLSTATE utilisés pour traduire un refus de la base en réponse HTTP. */
export const PG_UNICITE = '23505';
export const PG_CHECK = '23514';
export const PG_CLE_ETRANGERE = '23503';

export function codePg(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code: unknown }).code)
    : undefined;
}

export function contraintePg(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'constraint' in err
    ? String((err as { constraint: unknown }).constraint)
    : undefined;
}
