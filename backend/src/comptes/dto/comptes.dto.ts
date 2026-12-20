import { IsString, MaxLength, MinLength } from 'class-validator';
import { MDP_LONGUEUR_MAX, MDP_LONGUEUR_MIN } from '../../auth/mot-de-passe';

export class ChangementMotDePasseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MDP_LONGUEUR_MAX)
  ancien!: string;

  @IsString()
  @MinLength(MDP_LONGUEUR_MIN)
  @MaxLength(MDP_LONGUEUR_MAX)
  nouveau!: string;
}

export class SuppressionCompteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MDP_LONGUEUR_MAX)
  motDePasse!: string;
}
