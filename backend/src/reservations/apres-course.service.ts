import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { codePg, PG_UNICITE } from '../commun/erreurs-pg';
import { DatabaseService } from '../database/database.module';
import { MotifSignalement } from './dto/apres-course.dto';
import type { Etat } from './etats';

/**
 * RM-10 / D8d : note moyenne du chauffeur, sur ses évaluations non masquées, arrondie à 0,1
 * (colonne numeric(2,1)). NULL s'il n'a plus aucune évaluation visible. Une seule fonction,
 * appelée dans la transaction qui ajoute une évaluation (A1) et, en 5D, dans celle où le
 * support masque une évaluation abusive (EF-33) : la moyenne ne peut pas dériver.
 */
export async function recalculerNoteMoyenne(c: PoolClient, chauffeurId: string): Promise<void> {
  await c.query(
    `UPDATE chauffeur ch
        SET note_moyenne = (
              SELECT round(avg(e.note), 1)
                FROM evaluation e
                JOIN reservation r ON r.id = e.reservation_id
                JOIN service_taxi s ON s.id = r.service_id
               WHERE s.chauffeur_id = ch.id AND NOT e.masquee)
      WHERE ch.id = $1`,
    [chauffeurId],
  );
}

interface ReservationClient {
  etat: Etat;
  chauffeur_id: string;
  acceptee: boolean;
}

/** EF-11 (A1) et EF-12 (A2) : ce que le client fait après (ou pendant) la course. */
@Injectable()
export class ApresCourseService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * A1 : une note de 1 à 5, une seule fois, seulement sur une course TERMINEE. La note et la
   * nouvelle moyenne sont écrites dans la même transaction.
   */
  async evaluer(
    reservationId: string,
    clientId: string,
    note: number,
  ): Promise<{ reservationId: string; note: number; noteChauffeur: number | null }> {
    try {
      return await this.db.transaction(async (c) => {
        const r = await this.lire(c, reservationId, clientId);
        if (r.etat !== 'TERMINEE') {
          throw new ConflictException('Vous pourrez noter le chauffeur à la fin de la course');
        }
        await c.query('INSERT INTO evaluation (reservation_id, note) VALUES ($1, $2)', [
          reservationId,
          note,
        ]);
        await recalculerNoteMoyenne(c, r.chauffeur_id);
        const m = await c.query<{ note: number | null }>(
          'SELECT note_moyenne::float AS note FROM chauffeur WHERE id = $1',
          [r.chauffeur_id],
        );
        return { reservationId, note, noteChauffeur: m.rows[0].note };
      });
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        throw new ConflictException('Vous avez déjà noté cette course');
      }
      throw err;
    }
  }

  /**
   * A2 : un signalement par réservation (index de la migration 011), seulement si le
   * chauffeur avait accepté la demande. Statut OUVERT, traité par le support (EF-31, 5D).
   */
  async signaler(
    reservationId: string,
    clientId: string,
    motif: MotifSignalement,
  ): Promise<{ id: string; motif: MotifSignalement; statut: string }> {
    try {
      return await this.db.transaction(async (c) => {
        const r = await this.lire(c, reservationId, clientId);
        if (!r.acceptee) {
          throw new ConflictException(
            "Signalement possible seulement après l'acceptation de la demande par le chauffeur",
          );
        }
        const s = await c.query<{ id: string; statut: string }>(
          `INSERT INTO signalement (auteur_id, chauffeur_id, reservation_id, motif)
           VALUES ($1, $2, $3, $4) RETURNING id, statut`,
          [clientId, r.chauffeur_id, reservationId, motif],
        );
        return { id: s.rows[0].id, motif, statut: s.rows[0].statut };
      });
    } catch (err) {
      if (codePg(err) === PG_UNICITE) {
        throw new ConflictException('Vous avez déjà signalé cette course');
      }
      throw err;
    }
  }

  /**
   * La réservation du client, verrouillée. 404 si elle n'existe pas ou appartient à un autre
   * client (D6c). « acceptee » : une transition vers ACCEPTEE figure dans l'historique (une
   * annulation après acceptation reste signalable).
   */
  private async lire(
    c: PoolClient,
    reservationId: string,
    clientId: string,
  ): Promise<ReservationClient> {
    const r = await c.query<ReservationClient>(
      `SELECT r.etat, s.chauffeur_id,
              EXISTS (SELECT 1 FROM transition_etat t
                       WHERE t.reservation_id = r.id AND t.vers = 'ACCEPTEE') AS acceptee
         FROM reservation r JOIN service_taxi s ON s.id = r.service_id
        WHERE r.id = $1 AND r.client_id = $2
          FOR UPDATE OF r`,
      [reservationId, clientId],
    );
    if (r.rows.length === 0) throw new NotFoundException('Réservation introuvable');
    return r.rows[0];
  }
}
