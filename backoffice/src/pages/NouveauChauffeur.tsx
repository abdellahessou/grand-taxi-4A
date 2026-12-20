import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { ChauffeurCree, CreationChauffeur } from '../api/types';
import { useApi } from '../auth/session';
import { ErreurAction } from '../commun/Etat';
import { MotDePasseTemporaire } from '../commun/MotDePasseTemporaire';

const VIDE = {
  prenom: '',
  nom: '',
  cin: '',
  telephone: '',
  permisNumero: '',
  permisFin: '',
  immatriculation: '',
  numeroTaxi: '',
  agrementNumero: '',
  agrementFin: '',
  titulaireNom: '',
  titulaireTelephone: '',
};
type Champs = typeof VIDE;

/** Champs vides retirés : l'API refuse une chaîne vide là où le champ est facultatif. */
function versApi(c: Champs): CreationChauffeur {
  return {
    prenom: c.prenom.trim(),
    nom: c.nom.trim(),
    cin: c.cin.trim(),
    telephone: c.telephone.trim(),
    permisConfiance: { numero: c.permisNumero.trim(), dateFin: c.permisFin },
    vehicule: { immatriculation: c.immatriculation.trim(), numeroTaxi: c.numeroTaxi.trim() },
    agrement: {
      numero: c.agrementNumero.trim(),
      dateFin: c.agrementFin,
      titulaireNom: c.titulaireNom.trim(),
      ...(c.titulaireTelephone.trim() ? { titulaireTelephone: c.titulaireTelephone.trim() } : {}),
    },
  };
}

/**
 * EF-50 / RM-19 : l'ADMIN crée le compte après avoir vérifié les pièces. Le compte est validé
 * tout de suite ; un véhicule ou un agrément déjà connus sont reliés (D4a de 4B). Les contrôles
 * (format du CIN, pièce expirée, doublons) sont faits par l'API, qui renvoie un message lisible.
 */
export function NouveauChauffeur({ onFermer }: { onFermer: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const [c, setC] = useState<Champs>(VIDE);
  const creer = useMutation({
    mutationFn: (corps: CreationChauffeur) => api.post<ChauffeurCree>('/admin/chauffeurs', corps),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chauffeurs'] }),
  });

  if (creer.data) {
    return (
      <MotDePasseTemporaire
        pour={`${c.prenom} ${c.nom} (${c.telephone})`}
        motDePasse={creer.data.motDePasseTemporaire}
        expireLe={creer.data.expireLe}
        onFermer={onFermer}
      />
    );
  }

  const champ = (cle: keyof Champs, libelle: string, extra: Record<string, unknown> = {}) => (
    <label>
      {libelle}
      <input
        value={c[cle]}
        onChange={(e) => setC({ ...c, [cle]: e.target.value })}
        required={cle !== 'titulaireTelephone'}
        {...extra}
      />
    </label>
  );

  function soumettre(e: FormEvent) {
    e.preventDefault();
    creer.mutate(versApi(c));
  }

  return (
    <form className="carte formulaire" onSubmit={soumettre} aria-label="Nouveau chauffeur">
      <h2>Nouveau chauffeur</h2>
      <p className="discret">
        À remplir après vérification des pièces originales. Le compte est actif dès sa création.
      </p>
      <fieldset>
        <legend>Chauffeur</legend>
        {champ('prenom', 'Prénom', { maxLength: 50 })}
        {champ('nom', 'Nom', { maxLength: 80 })}
        {champ('cin', 'CIN', { maxLength: 12, placeholder: 'AB123456' })}
        {champ('telephone', 'Téléphone (identifiant)', { inputMode: 'tel', placeholder: '06…' })}
      </fieldset>
      <fieldset>
        <legend>Permis de confiance</legend>
        {champ('permisNumero', 'Numéro', { maxLength: 30 })}
        {champ('permisFin', 'Fin de validité', { type: 'date' })}
      </fieldset>
      <fieldset>
        <legend>Véhicule</legend>
        {champ('numeroTaxi', 'Numéro du taxi', { maxLength: 10 })}
        {champ('immatriculation', 'Immatriculation', { maxLength: 20 })}
      </fieldset>
      <fieldset>
        <legend>Agrément</legend>
        {champ('agrementNumero', 'Numéro', { maxLength: 40 })}
        {champ('agrementFin', 'Fin de validité', { type: 'date' })}
        {champ('titulaireNom', 'Titulaire', { maxLength: 120 })}
        {champ('titulaireTelephone', 'Téléphone du titulaire (facultatif)', { inputMode: 'tel' })}
      </fieldset>
      <ErreurAction erreur={creer.error} />
      <span className="actions">
        <button type="submit" disabled={creer.isPending}>
          {creer.isPending ? 'Création…' : 'Créer le compte'}
        </button>
        <button type="button" className="secondaire" onClick={onFermer}>
          Annuler
        </button>
      </span>
    </form>
  );
}
