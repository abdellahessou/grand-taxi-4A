import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Roles } from '../auth/decorateurs';
import { RechercheDto } from './dto/recherche.dto';
import { RechercheService } from './recherche.service';

@Controller('recherches')
export class RechercheController {
  constructor(private readonly recherche: RechercheService) {}

  /** POST et non GET : deux points et un nombre, plus lisibles en corps JSON qu'en URL. 200 : rien n'est créé. */
  @Post()
  @Roles('CLIENT')
  @HttpCode(200)
  rechercher(@Body() dto: RechercheDto) {
    return this.recherche.rechercher(dto);
  }
}
