import { Equals, IsBoolean, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { MDP_LONGUEUR_MAX, MDP_LONGUEUR_MIN } from '../mot-de-passe';

/** Connexion : la longueur n'est pas revérifiée ici (un mauvais mot de passe donne 401). */
export class IdentifiantsDto {
  @IsString()
  @MaxLength(25)
  telephone!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(MDP_LONGUEUR_MAX)
  motDePasse!: string;
}

/**
 * EF-49 (6-A). La confirmation du mot de passe reste dans l'app : elle protège d'une faute de
 * frappe, le serveur n'a rien à vérifier de plus. Option B : prénom seul, obligatoire.
 */
export class InscriptionClientDto {
  @IsString()
  @MaxLength(25)
  telephone!: string;

  @IsString()
  @MinLength(MDP_LONGUEUR_MIN)
  @MaxLength(MDP_LONGUEUR_MAX)
  motDePasse!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  prenom!: string;

  /** EF-60 : la case doit être cochée ; false ou absent donne 400. */
  @IsBoolean()
  @Equals(true, { message: 'Le consentement est obligatoire pour créer un compte' })
  consentement!: boolean;
}

export class RefreshDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}
