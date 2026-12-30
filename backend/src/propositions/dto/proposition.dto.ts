import { Type } from 'class-transformer';
import { IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { PointDto } from '../../reservations/dto/reservation.dto';

/** EF-86 : « Je cherche un taxi ». Envoyé au début, puis toutes les 20 s par l'app. */
export class AttenteDto {
  @ValidateNested()
  @Type(() => PointDto)
  position!: PointDto;

  @ValidateNested()
  @Type(() => PointDto)
  destination!: PointDto;

  @IsInt()
  @Min(1)
  @Max(6)
  nbPlaces!: number;
}

/** EF-88 : le chauffeur désigne un client en attente par son identifiant d'attente. */
export class ProposerDto {
  @IsUUID()
  attenteId!: string;
}
