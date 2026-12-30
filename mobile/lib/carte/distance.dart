/// Distance facile à lire : arrondie à 50 m sous 1 km (« 850 m »), puis à 100 m (« 7,1 km »).
/// Jamais « 0 m » : 50 m au moins.
String distanceLisible(int m) {
  final arrondie = m < 25 ? 50 : (m / 50).round() * 50;
  if (arrondie < 1000) return '$arrondie m';
  return '${(m / 1000).toStringAsFixed(1).replaceAll('.', ',')} km';
}
