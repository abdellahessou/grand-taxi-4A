/// D9 a (6-A) : mêmes règles que l'API (backend/src/auth/mot-de-passe.ts), vérifiées dans
/// l'app pour répondre tout de suite. L'API reste juge : elle refuse de toute façon.
const mdpLongueurMin = 8;
const mdpLongueurMax = 128;

/// Le mot de passe reprend-il le numéro de téléphone, sous l'une de ses formes ?
bool egalAuTelephone(String motDePasse, String telephone) {
  final chiffresTel = telephone.replaceAll(RegExp(r'\D'), '');
  if (chiffresTel.length < 9) return false;
  final neuf = chiffresTel.substring(chiffresTel.length - 9);
  final mdp = motDePasse.replaceAll(RegExp(r'[\s.\-()+]'), '');
  return {neuf, '0$neuf', '212$neuf', '00212$neuf'}.contains(mdp);
}

/// Règle non respectée, ou null. Les messages viennent de l'appelant (ARB).
enum RegleMotDePasse { tropCourt, tropLong, egalTelephone }

RegleMotDePasse? regleNonRespectee(String motDePasse, String telephone) {
  if (motDePasse.length < mdpLongueurMin) return RegleMotDePasse.tropCourt;
  if (motDePasse.length > mdpLongueurMax) return RegleMotDePasse.tropLong;
  if (egalAuTelephone(motDePasse, telephone)) return RegleMotDePasse.egalTelephone;
  return null;
}
