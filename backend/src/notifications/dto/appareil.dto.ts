import { IsIn, IsString, Length } from 'class-validator';

/** POST /appareils : jeton FCM du téléphone (D12d), envoyé par l'app après la connexion. */
export class EnregistrerAppareilDto {
  /** varchar(255) dans appareil_notification (migration 004). */
  @IsString()
  @Length(1, 255)
  jetonFcm!: string;

  @IsIn(['android', 'ios'])
  plateforme!: 'android' | 'ios';
}
