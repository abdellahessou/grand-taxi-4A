import { IsIn, IsInt, Max, Min } from 'class-validator';

/** A1 / EF-11 : note de 1 à 5 (contrainte evaluation_note_check de la migration 003). */
export class EvaluationDto {
  @IsInt()
  @Min(1)
  @Max(5)
  note!: number;
}

/**
 * A2 / EF-12 : liste fermée, pour que le support (5D) puisse trier et compter les
 * signalements. Pas de texte libre en V1 : rien à modérer, et le motif suffit pour ouvrir
 * le dossier.
 */
export const MOTIFS_SIGNALEMENT = [
  'CONDUITE_DANGEREUSE',
  'COMPORTEMENT',
  'TARIF_NON_RESPECTE',
  'ABSENT_AU_RENDEZ_VOUS',
  'AUTRE',
] as const;

export type MotifSignalement = (typeof MOTIFS_SIGNALEMENT)[number];

export class SignalementDto {
  @IsIn(MOTIFS_SIGNALEMENT)
  motif!: MotifSignalement;
}
