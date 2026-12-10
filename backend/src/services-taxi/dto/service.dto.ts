import { IsIn, IsInt, IsUUID, Max, Min } from 'class-validator';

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

/** RM-02 / EF-18 : correction du compteur de places occupées, une place à la fois. */
export class CorrigerPlacesDto {
  @IsIn([1, -1])
  delta!: 1 | -1;
}
