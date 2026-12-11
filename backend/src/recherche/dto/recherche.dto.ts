import { Type } from 'class-transformer';
import { IsInt, Max, Min, ValidateNested } from 'class-validator';
import { PointDto } from '../../reservations/dto/reservation.dto';

/** EF-03 / EF-04 : position du client, destination et nombre de places voulues. */
export class RechercheDto {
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
