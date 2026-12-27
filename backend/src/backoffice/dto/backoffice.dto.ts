import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ROLES = ['CLIENT', 'CHAUFFEUR', 'ADMIN', 'SUPPORT'] as const;

/** EF-32 : recherche d'un compte par une partie du téléphone ou du nom, et par rôle. */
export class RechercheUtilisateursDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+?\d*$/, { message: 'telephone : chiffres seulement' })
  telephone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  nom?: string;

  @IsOptional()
  @IsIn(ROLES)
  role?: (typeof ROLES)[number];
}

/** Même recherche, limitée aux comptes suspendus ou actifs. */
export class FiltreUtilisateursDto extends RechercheUtilisateursDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  suspendu?: 'true' | 'false';
}

export const STATUTS_SIGNALEMENT = ['OUVERT', 'TRAITE', 'CLASSE'] as const;
export type StatutSignalement = (typeof STATUTS_SIGNALEMENT)[number];

export class FiltreSignalementsDto {
  @IsOptional()
  @IsIn(STATUTS_SIGNALEMENT)
  statut?: StatutSignalement;
}

export class StatutSignalementDto {
  @IsIn(STATUTS_SIGNALEMENT)
  statut!: StatutSignalement;
}

/** EF-33 : une note, et une partie du téléphone du client ou du chauffeur. */
export class RechercheEvaluationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  note?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+?\d*$/, { message: 'telephone : chiffres seulement' })
  telephone?: string;
}

/** Même recherche, limitée aux évaluations masquées ou visibles. */
export class FiltreEvaluationsDto extends RechercheEvaluationsDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  masquee?: 'true' | 'false';
}

export class MasquageDto {
  @IsBoolean()
  masquee!: boolean;
}

/** D10 a : seuil passé dans la requête (hypothèse : 3 annulations en 30 jours). */
export class FiltreAnnulationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  jours: number = 30;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  min: number = 3;
}

export class ValeurParametreDto {
  @IsInt()
  valeur!: number;
}

/** D7 a : jours UTC, bornes incluses (AAAA-MM-JJ). */
export class FiltreStatistiquesDto {
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  du?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  au?: string;

  @IsOptional()
  @IsUUID()
  ligneId?: string;
}
