import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AUTH_PATHS } from './auth-paths';
import { Role } from './session.model';
import { SessionStore } from './session.store';

/** Accueil d'un rôle : l'administration pour un administrateur, les patients pour un praticien. */
export function roleHome(role: Role | null): string {
  return role === 'admin' ? AUTH_PATHS.admin : AUTH_PATHS.home;
}

/**
 * Route réservée à un rôle : roleGuard('admin') sur /admin/**, roleGuard('practitioner') sur
 * l'espace praticien (patients, agenda, facturation, pages de compte du praticien ; G Q84). Sans
 * session → /connexion?next= ; autre rôle → l'accueil de son propre rôle (fiche 00) : un praticien
 * arrive sur /patients, un administrateur sur /admin. Le serveur reste juge (403
 * ADMIN_ROLE_REQUIRED, 403 PRACTITIONER_ROLE_REQUIRED).
 */
export function roleGuard(role: Role): CanActivateFn {
  return (_route, state) => {
    const session = inject(SessionStore);
    const router = inject(Router);
    if (!session.authenticated()) {
      return router.createUrlTree([AUTH_PATHS.login], { queryParams: { next: state.url } });
    }
    return session.role() === role ? true : router.parseUrl(roleHome(session.role()));
  };
}
