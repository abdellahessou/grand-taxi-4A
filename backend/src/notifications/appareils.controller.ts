import { Body, Controller, Delete, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { DatabaseService } from '../database/database.module';
import { EnregistrerAppareilDto } from './dto/appareil.dto';

@Controller('appareils')
export class AppareilsController {
  constructor(private readonly db: DatabaseService) {}

  /**
   * D12d (a). Enregistre le jeton FCM du téléphone, envoyé par l'app à chaque connexion.
   * Le jeton est unique (migration 009) : renvoyé par le même utilisateur, il garde sa ligne et
   * son id ; renvoyé par un autre utilisateur (autre compte sur le même téléphone), il lui est
   * réattribué, pour que l'ancien compte ne reçoive plus les notifications de ce téléphone.
   * Un seul INSERT ... ON CONFLICT : deux envois simultanés ne créent pas de doublon.
   */
  @Post()
  @Roles('CLIENT', 'CHAUFFEUR')
  @HttpCode(201)
  async enregistrer(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Body() dto: EnregistrerAppareilDto,
  ) {
    const r = await this.db.query<{ id: string }>(
      `INSERT INTO appareil_notification (utilisateur_id, jeton_fcm, plateforme)
       VALUES ($1, $2, $3)
       ON CONFLICT (jeton_fcm) DO UPDATE
         SET utilisateur_id = EXCLUDED.utilisateur_id, plateforme = EXCLUDED.plateforme
       RETURNING id`,
      [u.id, dto.jetonFcm, dto.plateforme],
    );
    return { id: r.rows[0].id, jetonFcm: dto.jetonFcm, plateforme: dto.plateforme };
  }

  /**
   * 5E : à la déconnexion, l'app retire son jeton pour que le téléphone ne reçoive plus les
   * notifications de ce compte. Seul le propriétaire peut le retirer : un jeton inconnu ou
   * enregistré par un autre compte donne 404 (on ne dit pas lequel des deux).
   */
  @Delete(':jeton')
  @Roles('CLIENT', 'CHAUFFEUR')
  @HttpCode(204)
  async supprimer(@UtilisateurCourant() u: UtilisateurConnecte, @Param('jeton') jeton: string) {
    const r = await this.db.query(
      'DELETE FROM appareil_notification WHERE jeton_fcm = $1 AND utilisateur_id = $2',
      [jeton, u.id],
    );
    if (r.rowCount === 0) throw new NotFoundException('Appareil introuvable');
  }
}
