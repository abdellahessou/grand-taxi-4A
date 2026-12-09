# Conventions Git

## Branches (GitHub Flow)

- `main` est toujours stable : la CI y passe et l'application démarre.
- Tout travail se fait sur une branche courte, créée depuis `main` :
  - `feat/<sujet>` : nouvelle fonctionnalité (`feat/auth-jwt`)
  - `fix/<sujet>` : correction (`fix/expiration-demande`)
  - `docs/<sujet>`, `test/<sujet>`, `chore/<sujet>`, `ci/<sujet>`
- La branche revient dans `main` par une pull request, fusionnée seulement quand la CI est verte.
- Fusion en « squash » : un commit propre par fonctionnalité dans l'historique de `main`.
- Un tag marque chaque jalon validé : `v0.4.0` (étape 4), `v0.5.0` (étape 5).

## Messages de commit (Conventional Commits, en français)

```
<type>(<portée>): <ce que fait le commit, à l'infinitif ou au présent>
```

| Type | Usage |
|---|---|
| `feat` | nouvelle fonctionnalité |
| `fix` | correction de bug |
| `test` | ajout ou correction de tests |
| `docs` | documentation, rapport |
| `refactor` | réorganisation sans changement de comportement |
| `chore` | outillage, dépendances |
| `ci` | pipeline GitHub Actions |

Portées : `backend`, `bdd`, `auth`, `lignes`, `reservation`, `temps-reel`, `simulateur`, `osrm`, `infra`, `mobile`, `backoffice`, `docs`.

Exemples :

```
feat(reservation): verrou FOR UPDATE sur service_taxi
fix(temps-reel): retirer le taxi après 60 s sans position
test(bdd): vérifier le refus d'une seconde réservation active
```
