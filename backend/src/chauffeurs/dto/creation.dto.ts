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
  ValidateNested,
} from 'class-validator';

export class PermisConfianceDto {
  /** D3 a : stocké dans chauffeur.numero_permis. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  numero!: string;

  @IsDateString({ strict: true })
  dateFin!: string;
}

export class VehiculeCreationDto {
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

/** D2 a : titulaire et date de fin ajoutés au formulaire (RM-14, RM-22). */
export class AgrementCreationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  numero!: string;

  @IsDateString({ strict: true })
  dateFin!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  titulaireNom!: string;

  @IsOptional()
  @IsString()
  @MaxLength(25)
  titulaireTelephone?: string;

  /** Facultatif en V1 (une seule ville, P1) : sans elle, la seule ville de la table. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  ville?: string;
}

/** EF-50 / RM-19 : formulaire de création d'un compte chauffeur dans le back-office. */
export class CreationChauffeurDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  prenom!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  nom!: string;

  @IsString()
  @MaxLength(12)
  cin!: string;

  /** Identifiant de connexion du chauffeur. */
  @IsString()
  @MaxLength(25)
  telephone!: string;

  @ValidateNested()
  @Type(() => PermisConfianceDto)
  permisConfiance!: PermisConfianceDto;

  @ValidateNested()
  @Type(() => VehiculeCreationDto)
  vehicule!: VehiculeCreationDto;

  @ValidateNested()
  @Type(() => AgrementCreationDto)
  agrement!: AgrementCreationDto;
}
