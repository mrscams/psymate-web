import { Routes } from '@angular/router';

import { roleGuard } from '../../core/auth';

import { DataExportPage } from './pages/data-export.page';
import { EmotionsPage } from './pages/emotions.page';
import { PreferencesPage } from './pages/preferences.page';
import { ProfilePage } from './pages/profile.page';
import { SecurityPage, TWO_FACTOR_SEGMENT } from './pages/security.page';
import { TagsPage } from './pages/tags.page';
import { VerificationPage } from './pages/verification.page';

/**
 * Pages de compte du praticien : fermées à un administrateur, renvoyé vers /admin (G Q84). Il ne
 * garde que « Compte et sécurité » (mot de passe, 2FA, sessions).
 */
const PRACTITIONER_ONLY = roleGuard('practitioner');

/** Montées sous /mon-compte par app.routes.ts (authGuard, statusGuard). */
export const ACCOUNT_ROUTES: Routes = [
  // /mon-compte seul : les préférences (fiche 14) ; le dossier professionnel a son lien dans le bandeau d'état.
  { path: '', pathMatch: 'full', redirectTo: 'preferences' },
  {
    path: 'dossier-professionnel',
    component: VerificationPage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet du dossier professionnel@@account.verification.pageTitle:Dossier professionnel · PsyMate`,
  },
  {
    path: 'profil-public',
    component: ProfilePage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet du profil public@@profile.pageTitle:Profil public · PsyMate`,
  },
  {
    path: 'preferences',
    component: PreferencesPage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet des préférences@@preferences.pageTitle:Préférences · PsyMate`,
  },
  {
    path: 'emotions',
    component: EmotionsPage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet des émotions personnalisées@@vocabulary.pageTitle:Émotions personnalisées · PsyMate`,
  },
  {
    path: 'tags',
    component: TagsPage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet des tags@@vocabulary.tags.pageTitle:Tags · PsyMate`,
  },
  {
    path: 'securite',
    component: SecurityPage,
    title: $localize`:Titre d'onglet de Compte et sécurité@@account.security.pageTitle:Compte et sécurité · PsyMate`,
    // /mon-compte/securite/2fa : même page, le panneau d'activation ouvert (fiche 18 B).
    children: [{ path: TWO_FACTOR_SEGMENT, children: [] }],
  },
  {
    path: 'donnees',
    component: DataExportPage,
    canActivate: [PRACTITIONER_ONLY],
    title: $localize`:Titre d'onglet de Données et export@@account.data.pageTitle:Données et export · PsyMate`,
  },
];
