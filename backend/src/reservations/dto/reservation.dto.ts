import { Type } from 'class-transformer';
import { IsInt, IsLatitude, IsLongitude, IsUUID, Max, Min, ValidateNested } from 'class-validator';

export class PointDto {
  @IsLongitude()
  lon!: number;

  @IsLatitude()
  lat!: number;
}

export class CreerReservationDto {
  @IsUUID()
  serviceId!: string;

  /** EF-05 : 1 à 6 places, tout ou rien (RM-05). */
  @IsInt()
  @Min(1)
  @Max(6)
  nbPlaces!: number;

  @ValidateNested()
  @Type(() => PointDto)
  priseEnCharge!: PointDto;

  @ValidateNested()
  @Type(() => PointDto)
  depose!: PointDto;

  /** D5c : générée par l'app avant le premier envoi, réutilisée si la requête est rejouée. */
  @IsUUID()
  cleIdempotence!: string;
}
