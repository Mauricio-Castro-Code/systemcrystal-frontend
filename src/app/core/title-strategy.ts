import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

import { environment } from '../../environments/environment';

/**
 * Formatea el titulo de la pestania como "CRYSTAL | <SECCION>".
 * La seccion sale del `title` de la ruta activa (en mayusculas).
 */
@Injectable({ providedIn: 'root' })
export class CrystalTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const pageTitle = this.buildTitle(snapshot);
    const brand = environment.staging ? 'CRYSTAL · PRUEBAS' : 'CRYSTAL';
    this.title.setTitle(pageTitle ? `${brand} | ${pageTitle.toUpperCase()}` : brand);
  }
}
