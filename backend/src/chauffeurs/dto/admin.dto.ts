import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export const STATUTS = ['EN_ATTENTE', 'VALIDE', 'REFUSE'] as const;
export type StatutValidation = (typeof STATUTS)[number];

export class StatutDto {
  @IsIn(STATUTS)
  statut!: StatutValidation;
}

export class FiltreChauffeursDto {
  @IsOptional()
  @IsIn(STATUTS)
  statut?: StatutValidation;
}

export class SuspensionDto {
  @IsBoolean()
  suspendu!: boolean;
}
