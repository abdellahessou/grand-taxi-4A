import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { Public } from './decorateurs';
import { IdentifiantsDto, InscriptionChauffeurDto, RefreshDto } from './dto/auth.dto';

/** D9a : 5 requêtes par minute et par adresse IP sur toutes les routes /auth (force brute). */
@Public()
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('inscription')
  inscrire(@Body() dto: IdentifiantsDto) {
    return this.auth.inscrireClient(dto);
  }

  @Post('inscription/chauffeur')
  inscrireChauffeur(@Body() dto: InscriptionChauffeurDto) {
    return this.auth.inscrireChauffeur(dto);
  }

  @Post('connexion')
  @HttpCode(200)
  connecter(@Body() dto: IdentifiantsDto) {
    return this.auth.connecter(dto);
  }

  @Post('rafraichir')
  @HttpCode(200)
  rafraichir(@Body() dto: RefreshDto) {
    return this.auth.rafraichir(dto.refreshToken);
  }

  @Post('deconnexion')
  @HttpCode(204)
  async deconnecter(@Body() dto: RefreshDto): Promise<void> {
    await this.auth.deconnecter(dto.refreshToken);
  }
}
