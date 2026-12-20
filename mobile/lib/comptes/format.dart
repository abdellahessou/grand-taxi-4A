/// Dates des écrans de profil et d'historique, à l'heure du téléphone.
String dateHeure(DateTime d) {
  final l = d.toLocal();
  String deux(int n) => n.toString().padLeft(2, '0');
  return '${deux(l.day)}/${deux(l.month)}/${l.year} ${deux(l.hour)}:${deux(l.minute)}';
}

/// AAAA-MM-JJ de l'API en JJ/MM/AAAA.
String jour(String iso) {
  final p = iso.split('-');
  return p.length == 3 ? '${p[2]}/${p[1]}/${p[0]}' : iso;
}

/// Durée d'un service : « 2 h 05 » ou « 45 min ».
String duree(int secondes) {
  final minutes = secondes ~/ 60;
  if (minutes < 60) return '$minutes min';
  return '${minutes ~/ 60} h ${(minutes % 60).toString().padLeft(2, '0')}';
}
