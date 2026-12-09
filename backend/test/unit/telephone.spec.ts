import { normaliserTelephone } from '../../src/commun/telephone';

describe('normaliserTelephone (EF-01)', () => {
  it.each([
    ['0612345678', '+212612345678'],
    ['06 12 34 56 78', '+212612345678'],
    ['06-12-34-56-78', '+212612345678'],
    ['+212712345678', '+212712345678'],
    ['00212712345678', '+212712345678'],
    ['212612345678', '+212612345678'],
  ])('%s devient %s', (saisie, attendu) => {
    expect(normaliserTelephone(saisie)).toBe(attendu);
  });

  it.each(['0512345678', '061234567', '06123456789', '+33612345678', 'abc', ''])(
    'refuse %s',
    (saisie) => {
      expect(normaliserTelephone(saisie)).toBeNull();
    },
  );
});
