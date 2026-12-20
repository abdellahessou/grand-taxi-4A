import { ErreurApi } from '../api/client';
import type { ServiceOuvert } from '../api/types';
import { ErreurAction } from '../commun/Etat';
import { dateHeure } from '../commun/format';

/**
 * 6-B : erreur d'une action sur une ligne. Pour un 409 SERVICES_OUVERTS (désactivation,
 * réimport), la liste des taxis encore en service, pour que l'administrateur sache qui
 * contacter ; sinon le message de l'API.
 */
export function ServicesOuverts({ erreur }: { erreur: Error | null }) {
  if (!(erreur instanceof ErreurApi) || erreur.code !== 'SERVICES_OUVERTS') {
    return <ErreurAction erreur={erreur} />;
  }
  const services = (erreur.corps?.services ?? []) as ServiceOuvert[];
  return (
    <div role="alert" className="erreur">
      <p>
        Impossible : {services.length} taxi(s) sont encore en service sur cette ligne. Attendez la fin
        de leur service.
      </p>
      <ul>
        {services.map((s) => (
          <li key={s.serviceId}>
            Taxi n° {s.numeroTaxi} · {s.telephoneChauffeur ?? 'chauffeur sans téléphone'} · en service
            depuis {dateHeure(s.debut)}
          </li>
        ))}
      </ul>
    </div>
  );
}
