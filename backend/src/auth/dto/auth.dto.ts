import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class IdentifiantsDto {
  @IsString()
  @MaxLength(25)
  telephone!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  motDePasse!: string;
}

export class AgrementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  numero!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  titulaireNom!: string;

  @IsOptional()
  @IsString()
  @MaxLength(25)
  titulaireTelephone?: string;

  @IsDateString()
  dateFin!: string;

  @IsString()
  @IsNotEmpty()
  ville!: string;
}

export class VehiculeDto {
  @IsString()
  @Matches(/^[0-9A-Za-z\- |]{3,20}$/)
  immatriculation!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  numeroTaxi!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  capacite?: number;
}

/** EF-14 avec D8a : seulement des numéros, pas de pièces jointes. */
export class InscriptionChauffeurDto extends IdentifiantsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  numeroPermis!: string;

  @ValidateNested()
  @Type(() => AgrementDto)
  agrement!: AgrementDto;

  @ValidateNested()
  @Type(() => VehiculeDto)
  vehicule!: VehiculeDto;
}

export class RefreshDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
