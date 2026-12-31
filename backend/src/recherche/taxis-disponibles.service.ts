import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { ParametresService } from '../parametres/parametres.service';
import { PointGeo } from './classement';

/**
 * EF-84 : taxi montré sur la carte du client. Liste fermée de champs : ni le nom du chauffeur, ni
 * l'immatriculation, qui n'est donnée au client qu'après l'acceptation (EF-65).
 */
export interface TaxiDisponible {
  serviceId: string;
  numeroTaxi: string;
  ligne: { id: string; nom: string };
  placesLibres: number;
  /** Note moyenne du chauffeur, null tant qu'il n'a pas été noté. */
  note: number | null;
  position: PointGeo;
  /**
   * Abscisse du taxi sur le tracé (m), calculée à la réception de sa position. Une avenue peut
   * être empruntée deux fois par le même tracé (5B-bis) : l'app ne peut pas retrouver cette
   * valeur à partir du seul point, et elle en a besoin pour dire si le taxi a dépassé le client.
   */
  abscisseM: number;
  aLaStation: boolean;
  /** ENF-05 : position reçue il y a plus de position_non_a_jour_s ; le taxi est grisé. */
  nonAJour: boolean;
}

/**
 * EF-84, carte du client : tous les taxis en service avec au moins une place libre, sur toutes
 * les lignes actives. Mêmes exclusions que la recherche (position de plus de position_retrait_s,
 * déviation RM-16), sauf les deux qui dépendent du client : un taxi qui l'a dépassé, ou encore à
 * la station (RM-11), reste affiché et l'app explique pourquoi il ne peut pas être demandé. La
 * requête ne reçoit aucune position : celle du client reste sur son téléphone (ENF-12).
 * Un taxi complet n'est pas dans la liste, sauf celui dont le client a ouvert la fiche (« ouvert ») :
 * il revient avec 0 place, et l'app peut dire « complet » au lieu de « plus disponible ».
 * C'est un affichage. POST /reservations refait tous les contrôles sous verrou.
 */
@Injectable()
export class TaxisDisponiblesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly parametres: ParametresService,
  ) {}

  async lister(ouvert?: string): Promise<TaxiDisponible[]> {
    const [seuils, s] = await Promise.all([
      this.parametres.seuils(),
      this.db.query<{
        id: string;
        ligneId: string;
        ligneNom: string;
        numeroTaxi: string;
        libres: number;
        note: number | null;
        aLaStation: boolean;
      }>(
        `SELECT s.id, l.id AS "ligneId", l.nom AS "ligneNom", v.numero_taxi AS "numeroTaxi",
                (s.capacite - s.places_occupees - s.places_reservees)::int AS libres,
                ch.note_moyenne::float AS note, s.a_la_station AS "aLaStation"
           FROM service_taxi s
           JOIN vehicule v ON v.id = s.vehicule_id
           JOIN chauffeur ch ON ch.id = s.chauffeur_id
           JOIN ligne l ON l.id = s.ligne_id
          WHERE s.fin IS NULL AND l.active
            AND (s.capacite - s.places_occupees - s.places_reservees >= 1 OR s.id = $1::uuid)
          ORDER BY l.nom, v.numero_taxi, s.id`,
        [ouvert ?? null],
      ),
    ]);
    const etats = await this.etatTaxi.lirePlusieurs(s.rows.map((x) => x.id));
    const maintenant = Date.now();
    return s.rows.flatMap((x) => {
      const etat = etats.get(x.id);
      if (!etat || etat.ligneId !== x.ligneId || etat.deviation) return [];
      const ageMs = maintenant - etat.lastSeen;
      if (ageMs > seuils.position_retrait_s * 1000) return [];
      return [
        {
          serviceId: x.id,
          numeroTaxi: x.numeroTaxi,
          ligne: { id: x.ligneId, nom: x.ligneNom },
          placesLibres: x.libres,
          note: x.note,
          position: { lat: etat.lat, lon: etat.lon },
          abscisseM: Math.round(etat.abscisse),
          aLaStation: x.aLaStation,
          nonAJour: ageMs > seuils.position_non_a_jour_s * 1000,
        },
      ];
    });
  }
}
