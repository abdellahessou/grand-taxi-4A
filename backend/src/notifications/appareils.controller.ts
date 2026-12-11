import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Roles, UtilisateurCourant } from '../auth/decorateurs';
import type { UtilisateurConnecte } from '../auth/types';
import { DatabaseService } from '../database/database.module';
import { EnregistrerAppareilDto } from './dto/appareil.dto';

@Controller('appareils')
export class AppareilsController {
  constructor(private readonly db: DatabaseService) {}

  /**
   * D12d (a). Enregistre le jeton FCM du téléphone. L'app l'envoie à chaque connexion : le même
   * jeton pour le même utilisateur n'est donc inséré qu'une fois (pas de doublon, pas d'erreur).
   */
  @Post()
  @Roles('CLIENT', 'CHAUFFEUR')
  @HttpCode(201)
  async enregistrer(
    @UtilisateurCourant() u: UtilisateurConnecte,
    @Body() dto: EnregistrerAppareilDto,
  ) {
    // Types explicites : $1 et $2 servent à la fois dans l'INSERT et dans les WHERE (sinon 42P08).
    const r = await this.db.query<{ id: string }>(
      `WITH nouveau AS (
         INSERT INTO appareil_notification (utilisateur_id, jeton_fcm, plateforme)
         SELECT $1::uuid, $2::varchar, $3::varchar
          WHERE NOT EXISTS (SELECT 1 FROM appareil_notification
                             WHERE utilisateur_id = $1 AND jeton_fcm = $2)
         RETURNING id
       )
       SELECT id FROM nouveau
       UNION ALL
       SELECT id FROM appareil_notification WHERE utilisateur_id = $1 AND jeton_fcm = $2
       LIMIT 1`,
      [u.id, dto.jetonFcm, dto.plateforme],
    );
    return { id: r.rows[0].id, jetonFcm: dto.jetonFcm, plateforme: dto.plateforme };
  }
}
