import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

const sansEspacesAutour = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * PATCH /admin/lignes/:id : activation (5D) et, depuis 6-B, renommage. Les deux champs sont
 * facultatifs ; un corps vide est refusé par le service (400).
 */
export class ModificationLigneDto {
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Transform(sansEspacesAutour)
  @IsString()
  @Length(3, 120)
  nom?: string;
}

/** Un tarif en dirhams : strictement positif, deux décimales, borné par numeric(5,2). */
const TARIF = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };

/** EF-72 (6-B) : tarifs de jour et de nuit d'une ligne. null = pas de tarif de nuit. */
export class TarifsLigneDto {
  @IsNumber(TARIF)
  @Min(0.01)
  @Max(999.99)
  tarifDh!: number;

  @ValidateIf((_, v) => v !== null)
  @IsNumber(TARIF)
  @Min(0.01)
  @Max(999.99)
  tarifNuitDh!: number | null;
}

/** 6-B : renommer un arrêt. */
export class RenommageArretDto {
  @Transform(sansEspacesAutour)
  @IsString()
  @Length(2, 120)
  nom!: string;
}
