import { Component, inject } from '@angular/core';
import { Routes } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  template: `<main>
    <img src="logo.png" alt="Crystal" width="48" />
    <h1>Perfil de chofer</h1>
    <p>Las funciones de chofer están en pausa en este ambiente.</p>
    <button type="button" (click)="leave()">Cerrar sesión</button>
  </main>`,
  styles: `
    main {
      max-width: 26rem;
      margin: 15vh auto;
      padding: 1.5rem;
      color: var(--of-title);
      text-align: center;
    }
    button {
      border: none;
      border-radius: 12px;
      padding: 1rem;
      background: var(--of-title);
      color: white;
      font: inherit;
      cursor: pointer;
    }
  `,
})
class DriverPaused {
  private auth = inject(AuthService);
  async leave() {
    await this.auth.signOut();
    window.location.assign('/login');
  }
}

export const MI_RUTA_ROUTES: Routes = [{ path: '', component: DriverPaused }];
