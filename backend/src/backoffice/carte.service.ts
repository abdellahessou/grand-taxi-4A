import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.module';
import { EtatTaxiStore } from '../etat-taxi/etat-taxi.store';
import { ParametresService } from '../parametres/parametres.service';
import { EtatCarte, etatsCarte } from './etats-carte';

export interface TaxiCarte {
  serviceId: string;
  numeroTaxi: string;
  ligneId: string;
  ligneNom: string;
  capacite: number;
  placesLibres: number;
  /** État du marqueur : le premier de etats. */
  etat: EtatCarte;
  etats: EtatCarte[];
  /** null : aucune position dans Redis (service tout juste ouvert, ou plus rien depuis 5 min). */
  position: { lat: number; lon: number } | null;
  agePositionS: number | null;
  /** Position trop ancienne : le taxi n'est plus proposé aux clients (position_retrait_s). */
  retireDeLaRecherche: boolean;
}

export interface CarteEnDirect {
  /** Heure du serveur : les âges sont calculés à cet instant, pas avec l'horloge du navigateur. */
  releveLe: string;
  /** Seuils de la table parametre, pour que l'écran les affiche sans les écrire en dur. */
  seuils: { nonAJourS: number; retraitS: number; deviationS: number };
  taxis: TaxiCarte[];
}

/**
 * EF-70 (6-D) : carte en direct des taxis en service. Les services et les places viennent de
 * PostgreSQL, qui fait foi ; les positions viennent de Redis, en un seul aller-retour (pipeline)
 * quel que soit le nombre de taxis. Rien sur le chauffeur ni l'immatriculation : la carte ne
 * sert pas à identifier une personne (minimisation des données, loi 09-08).
 */
@Injectable()
export class CarteService {
  constructor(
    private readonly db: DatabaseService,
    private readonly etatTaxi: EtatTaxiStore,
    private readonly parametres: ParametresService,
  ) {}

  async taxis(): Promise<CarteEnDirect> {
    const [seuils, services] = await Promise.all([
      this.parametres.seuils(),
      this.db.query<{
        serviceId: string;
        numeroTaxi: string;
        ligneId: string;
        ligneNom: string;
        capacite: number;
        placesLibres: number;
        aLaStation: boolean;
      }>(
        `SELECT s.id AS "serviceId", v.numero_taxi AS "numeroTaxi", l.id AS "ligneId",
                l.nom AS "ligneNom", s.capacite,
                (s.capacite - s.places_occupees - s.places_reservees)::int AS "placesLibres",
                s.a_la_station AS "aLaStation"
           FROM service_taxi s
           JOIN vehicule v ON v.id = s.vehicule_id
           JOIN ligne l ON l.id = s.ligne_id
          WHERE s.fin IS NULL
          ORDER BY l.nom, v.numero_taxi, s.id`,
      ),
    ]);
    const vivants = await this.etatTaxi.lirePlusieurs(services.rows.map((s) => s.serviceId));
    const maintenant = Date.now();
    return {
      releveLe: new Date(maintenant).toISOString(),
      seuils: {
        nonAJourS: seuils.position_non_a_jour_s,
        retraitS: seuils.position_retrait_s,
        deviationS: seuils.deviation_s,
      },
      taxis: services.rows.map(({ aLaStation, ...s }) => {
        const v = vivants.get(s.serviceId);
        const agePositionS = v ? Math.max(0, Math.floor((maintenant - v.lastSeen) / 1000)) : null;
        const etats = etatsCarte(
          {
            agePositionS,
            enDeviation: v?.deviation ?? false,
            aLaStation,
            placesLibres: s.placesLibres,
          },
          seuils,
        );
        return {
          ...s,
          etat: etats[0],
          etats,
          position: v ? { lat: v.lat, lon: v.lon } : null,
          agePositionS,
          retireDeLaRecherche: agePositionS === null || agePositionS >= seuils.position_retrait_s,
        };
      }),
    };
  }
}
