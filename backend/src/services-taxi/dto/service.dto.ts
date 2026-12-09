import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class DemarrerServiceDto {
  @IsUUID()
  vehiculeId!: string;

  @IsUUID()
  ligneId!: string;

  /** EF-15 : le chauffeur saisit ses places libres ; la base stocke les places occupées. */
  @IsInt()
  @Min(0)
  @Max(6)
  placesLibres!: number;
}

export class ChangerLigneDto {
  @IsUUID()
  ligneId!: string;
}
