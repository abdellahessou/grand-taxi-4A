import 'dart:async';

import 'package:material_ui/material_ui.dart';

/// Lance [action] dès que l'écran devient visible, puis toutes les [periode] tant qu'il le reste.
/// Rien ne part quand un autre écran est ouvert par-dessus ou quand l'app passe en arrière-plan :
/// ni données mobiles ni batterie pour une carte que personne ne regarde.
class RepeterSiVisible extends StatefulWidget {
  const RepeterSiVisible({
    super.key,
    required this.action,
    required this.child,
    this.periode = const Duration(seconds: 5),
  });

  final Future<void> Function() action;
  final Duration periode;
  final Widget child;

  @override
  State<RepeterSiVisible> createState() => _RepeterSiVisibleState();
}

class _RepeterSiVisibleState extends State<RepeterSiVisible> with WidgetsBindingObserver {
  Timer? _minuterie;
  bool _enCours = false;
  bool _ecranDevant = true;
  bool _appDevant = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _appDevant = _devant(WidgetsBinding.instance.lifecycleState);
  }

  /// « inactive » : une fenêtre du système (autorisation, volet) est posée sur l'app, encore visible.
  bool _devant(AppLifecycleState? e) =>
      e == null || e == AppLifecycleState.resumed || e == AppLifecycleState.inactive;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _ecranDevant = ModalRoute.isCurrentOf(context) ?? true;
    _ajuster();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _appDevant = _devant(state);
    _ajuster();
  }

  void _ajuster() {
    final visible = _ecranDevant && _appDevant;
    if (visible == (_minuterie != null)) return;
    if (visible) {
      _minuterie = Timer.periodic(widget.periode, (_) => _lancer());
      // Hors de la construction du widget : l'action peut modifier un provider.
      Future.microtask(_lancer);
    } else {
      _minuterie?.cancel();
      _minuterie = null;
    }
  }

  /// Un seul appel à la fois : sur un réseau lent, les demandes ne s'empilent pas.
  Future<void> _lancer() async {
    if (_enCours || !mounted) return;
    _enCours = true;
    try {
      await widget.action();
    } finally {
      _enCours = false;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _minuterie?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
