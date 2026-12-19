import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { genererMotDePasseTemporaire, hacherMotDePasse } from '../auth/mot-de-passe';
import { ParametresService } from '../parametres/parametres.service';
import { Sms } from '../sms/sms';

export interface MotDePasseTemporaire {
  /** D5 a : renvoyé une seule fois au back-office, jamais stocké en clair. */
  motDePasseTemporaire: string;
  expireLe: string;
}

/**
 * RM-20 : un mot de passe temporaire est posé à la création d'un compte chauffeur (ADMIN) ou
 * quand un utilisateur l'a oublié (SUPPORT, EF-59). Il doit être changé à la connexion
 * suivante (EF-51) et ne vaut que mdp_temporaire_duree_h heures (D6 a).
 */
@Injectable()
export class MotDePasseTemporaireService {
  constructor(
    private readonly parametres: ParametresService,
    private readonly sms: Sms,
  ) {}

  /** À appeler dans la transaction qui crée ou modifie le compte. */
  async poser(c: PoolClient, utilisateurId: string): Promise<MotDePasseTemporaire> {
    const { mdp_temporaire_duree_h: dureeH } = await this.parametres.seuils();
    const motDePasse = genererMotDePasseTemporaire();
    const hash = await hacherMotDePasse(motDePasse);
    const r = await c.query<{ expire_le: Date }>(
      `UPDATE utilisateur
          SET mot_de_passe_hash = $2, mot_de_passe_temporaire = true,
              mdp_temporaire_expire_le = now() + make_interval(hours => $3)
        WHERE id = $1
        RETURNING mdp_temporaire_expire_le AS expire_le`,
      [utilisateurId, hash, dureeH],
    );
    return { motDePasseTemporaire: motDePasse, expireLe: r.rows[0].expire_le.toISOString() };
  }

  /** Après le COMMIT : un SMS ne doit pas partir pour un compte finalement non créé. */
  async envoyer(
    telephone: string,
    m: MotDePasseTemporaire,
    contexte: 'CREATION' | 'REINITIALISATION',
  ): Promise<void> {
    const debut =
      contexte === 'CREATION'
        ? 'Grand Taxi : votre compte chauffeur est créé.'
        : 'Grand Taxi : votre mot de passe a été réinitialisé.';
    // Heure de Rabat = UTC (choix de 5D pour les statistiques, sans changement d'heure).
    const jusquA = m.expireLe.slice(0, 16).replace('T', ' ');
    await this.sms.envoyer(telephone, {
      type: 'MOT_DE_PASSE_TEMPORAIRE',
      texte: `${debut} Mot de passe temporaire : ${m.motDePasseTemporaire}, valable jusqu'au ${jusquA} (heure de Rabat). Vous devrez le changer à la connexion.`,
    });
  }
}
