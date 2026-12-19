import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** EF-52 : les deux usages prévus du SMS (RM-20). */
export type TypeSms = 'MOT_DE_PASSE_TEMPORAIRE' | 'CODE_CONFIRMATION';

export interface MessageSms {
  type: TypeSms;
  texte: string;
}

/**
 * EF-52 / RM-20 : point d'extension des SMS, sur le modèle du Notificateur (D12d). Le reste du
 * code ne dépend que de cette classe abstraite : brancher un vrai fournisseur (extension) ne
 * touche que ce module.
 */
export abstract class Sms {
  abstract envoyer(telephone: string, message: MessageSms): Promise<void>;
}

export interface SmsJournalise extends MessageSms {
  telephone: string;
  le: number;
}

const TAILLE_HISTORIQUE = 100;

/**
 * Adaptateur « journal » (V1) : le SMS est écrit dans les logs au lieu d'être envoyé. Le
 * mot de passe temporaire apparaît donc dans les logs : acceptable en développement seulement,
 * c'est une des raisons pour lesquelles un vrai fournisseur est nécessaire avant toute mise en
 * service. Les derniers messages restent en mémoire pour les tests et la démo.
 */
@Injectable()
export class SmsJournal extends Sms {
  private readonly logger = new Logger('Sms');
  readonly historique: SmsJournalise[] = [];

  envoyer(telephone: string, message: MessageSms): Promise<void> {
    this.historique.push({ ...message, telephone, le: Date.now() });
    if (this.historique.length > TAILLE_HISTORIQUE) this.historique.shift();
    this.logger.log(`→ ${telephone} [${message.type}] ${message.texte}`);
    return Promise.resolve();
  }
}

/** Adaptateurs connus. Une autre valeur de SMS_ADAPTATEUR empêche l'API de démarrer. */
export const ADAPTATEURS_SMS = ['journal'] as const;
export type AdaptateurSms = (typeof ADAPTATEURS_SMS)[number];

export function lireAdaptateurSms(valeur: unknown): AdaptateurSms {
  const v = typeof valeur === 'string' && valeur.trim() ? valeur.trim() : 'journal';
  if (!(ADAPTATEURS_SMS as readonly string[]).includes(v)) {
    throw new Error(`SMS_ADAPTATEUR inconnu : ${v} (valeurs possibles : journal)`);
  }
  return v as AdaptateurSms;
}

@Global()
@Module({
  providers: [
    SmsJournal,
    {
      provide: Sms,
      inject: [ConfigService, SmsJournal],
      // Un seul adaptateur en V1 ; le choix passe déjà par la configuration pour l'extension.
      useFactory: (config: ConfigService, journal: SmsJournal): Sms => {
        lireAdaptateurSms(config.get<string>('smsAdaptateur'));
        return journal;
      },
    },
  ],
  exports: [Sms, SmsJournal],
})
export class SmsModule {}
