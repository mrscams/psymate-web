import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { PatientApi } from './patient.api';
import { BillingProfileView, PatientBillingView } from './patient-billing.model';
import {
  PatientChanges,
  PatientCreateInput,
  PatientVersion,
  PatientView,
  versionDiffs,
} from './patient.model';

export type ActionStatus = 'idle' | 'busy' | 'error';

interface PatientState {
  patient: Loadable<PatientView>;
  versions: Loadable<PatientVersion[]>;
  /**
   * Nombre de séances (méta de la fiche) ; null tant qu'il n'est pas lu ou s'il est illisible :
   * la méta s'en passe alors, sans bloc d'erreur.
   */
  sessionCount: number | null;
  /** Enregistrement (création ou modification) : statut et problème (422 → champs). */
  saveStatus: ActionStatus;
  saveProblem: ApiProblem | null;
  /** Archivage ou restauration depuis la fiche. */
  archiveStatus: ActionStatus;
  archiveProblem: ApiProblem | null;
  /**
   * Profil de facturation du patient (M15-21 : tarif, adresse, destinataire tiers) et ce que l'API
   * dit de sa facturation (reste dû, tarif commun) : deux blocs à trois états, indépendants de la
   * fiche (un échec n'empêche ni de lire ni d'enregistrer le reste).
   */
  billingProfile: Loadable<BillingProfileView>;
  billing: Loadable<PatientBillingView>;
  /** Enregistrement du profil de facturation (PUT) : statut et problème (422 → champs). */
  billingStatus: ActionStatus;
  billingProblem: ApiProblem | null;
}

const initialState: PatientState = {
  patient: idle(),
  versions: idle(),
  sessionCount: null,
  saveStatus: 'idle',
  saveProblem: null,
  archiveStatus: 'idle',
  archiveProblem: null,
  billingProfile: idle(),
  billing: idle(),
  billingStatus: 'idle',
  billingProblem: null,
};

/**
 * Fiche d'un patient (fiche 16), fournie par la page : lecture, création, modification (PATCH,
 * drapeaux, tags), archivage, restauration, historique des versions. Après une écriture, la fiche
 * vient de la réponse du serveur et l'historique est relu ; rien n'est recalculé localement.
 */
export const PatientStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    current: computed(() => store.patient().data),
    archived: computed(() => !!store.patient().data?.archivedAt),
    history: computed(() => versionDiffs(store.versions().data ?? [])),
    busy: computed(
      () =>
        store.saveStatus() === 'busy' ||
        store.archiveStatus() === 'busy' ||
        store.billingStatus() === 'busy',
    ),
  })),
  withMethods((store, api = inject(PatientApi)) => {
    async function loadVersions(id: string): Promise<void> {
      patchState(store, { versions: loading(store.versions()) });
      try {
        patchState(store, { versions: loaded(await api.versions(id)) });
      } catch (error) {
        patchState(store, { versions: failed(asProblem(error), store.versions()) });
      }
    }

    /** Méta « n séances » : une erreur la laisse simplement absente (aucune donnée inventée). */
    async function loadSessionCount(id: string): Promise<void> {
      try {
        const count = await api.sessionCount(id);
        if (store.patient().data?.id === id) patchState(store, { sessionCount: count });
      } catch {
        patchState(store, { sessionCount: null });
      }
    }

    /** GET …/billing-profile : un échec laisse la fiche lisible et modifiable, sans ces champs. */
    async function loadBillingProfile(id: string): Promise<void> {
      patchState(store, { billingProfile: loading(store.billingProfile()) });
      try {
        const profile = await api.billingProfile(id);
        if (store.patient().data?.id === id) patchState(store, { billingProfile: loaded(profile) });
      } catch (error) {
        patchState(store, { billingProfile: failed(asProblem(error), store.billingProfile()) });
      }
    }

    /** GET …/billing : relu après chaque écriture du profil, jamais recalculé. */
    async function loadBilling(id: string): Promise<void> {
      patchState(store, { billing: loading(store.billing()) });
      try {
        const billing = await api.billing(id);
        if (store.patient().data?.id === id) patchState(store, { billing: loaded(billing) });
      } catch (error) {
        patchState(store, { billing: failed(asProblem(error), store.billing()) });
      }
    }

    return {
      /**
       * GET /api/patients/{id} puis l'historique des versions et le nombre de séances ; le profil de
       * facturation et la facturation du patient sont demandés en même temps, sans être attendus.
       */
      async load(id: string): Promise<void> {
        // Un autre dossier (même page, autre :id) : rien du précédent ne reste affiché.
        if (store.patient().data?.id !== id)
          patchState(store, {
            patient: idle(),
            versions: idle(),
            sessionCount: null,
            billingProfile: idle(),
            billing: idle(),
            billingProblem: null,
          });
        patchState(store, { patient: loading(store.patient()) });
        try {
          patchState(store, { patient: loaded(await api.get(id)) });
        } catch (error) {
          patchState(store, { patient: failed(asProblem(error), store.patient()) });
          return;
        }
        // Profil et facturation ne retardent pas la fiche : leurs blocs ont leurs propres états.
        void loadBillingProfile(id);
        void loadBilling(id);
        await Promise.all([loadVersions(id), loadSessionCount(id)]);
      },

      loadVersions,
      loadBillingProfile,
      loadBilling,

      /**
       * PUT /api/patients/{id}/billing-profile (les quatre champs) : le profil vient de la réponse,
       * puis la facturation du patient est relue (tarif commun). false si refusé (billingProblem).
       */
      async saveBillingProfile(profile: BillingProfileView): Promise<boolean> {
        const id = store.patient().data?.id;
        if (!id) return false;
        patchState(store, { billingStatus: 'busy', billingProblem: null });
        try {
          const saved = await api.saveBillingProfile(id, profile);
          patchState(store, { billingStatus: 'idle', billingProfile: loaded(saved) });
        } catch (error) {
          patchState(store, { billingStatus: 'error', billingProblem: asProblem(error) });
          return false;
        }
        void loadBilling(id);
        return true;
      },

      /** POST /api/patients ; la fiche créée, ou null (problème dans saveProblem). */
      async create(input: PatientCreateInput): Promise<PatientView | null> {
        patchState(store, { saveStatus: 'busy', saveProblem: null });
        try {
          const patient = await api.create(input);
          patchState(store, { saveStatus: 'idle', patient: loaded(patient) });
          return patient;
        } catch (error) {
          patchState(store, { saveStatus: 'error', saveProblem: asProblem(error) });
          return null;
        }
      },

      /**
       * Enregistre les changements dans l'ordre PATCH → drapeaux levés → drapeaux posés → tags.
       * Chaque réponse remplace la fiche affichée : sur une erreur en cours de route, ce qui est
       * déjà enregistré reste visible. L'historique est relu si le PATCH a créé une version ; en cas
       * de succès, sans attendre cette relecture (UX-S10) : la page remet le formulaire sur la fiche
       * enregistrée tout de suite, une saisie faite juste après n'est pas écrasée.
       */
      async update(changes: PatientChanges): Promise<boolean> {
        const id = store.patient().data?.id;
        if (!id) return false;
        patchState(store, { saveStatus: 'busy', saveProblem: null });
        const accept = (patient: PatientView) => patchState(store, { patient: loaded(patient) });
        try {
          if (changes.patch) accept(await api.patch(id, changes.patch));
          for (const kind of changes.flagsToClear) accept(await api.clearFlag(id, kind));
          for (const flag of changes.flagsToSet) {
            accept(await api.addFlag(id, flag.kind, flag.reason || undefined));
          }
          if (changes.tags) accept(await api.replaceTags(id, changes.tags));
          patchState(store, { saveStatus: 'idle' });
        } catch (error) {
          patchState(store, { saveStatus: 'error', saveProblem: asProblem(error) });
          if (changes.patch) await loadVersions(id);
          return false;
        }
        if (changes.patch) void loadVersions(id);
        return true;
      },

      /** DELETE /api/patients/{id} (archivage logique, idempotent). */
      async archive(): Promise<boolean> {
        const id = store.patient().data?.id;
        if (!id) return false;
        patchState(store, { archiveStatus: 'busy', archiveProblem: null });
        try {
          await api.archive(id);
          patchState(store, { archiveStatus: 'idle' });
          return true;
        } catch (error) {
          patchState(store, { archiveStatus: 'error', archiveProblem: asProblem(error) });
          return false;
        }
      },

      /** POST /api/patients/{id}/restore : la fiche redevient modifiable. */
      async restore(): Promise<boolean> {
        const id = store.patient().data?.id;
        if (!id) return false;
        patchState(store, { archiveStatus: 'busy', archiveProblem: null });
        try {
          patchState(store, { patient: loaded(await api.restore(id)), archiveStatus: 'idle' });
          return true;
        } catch (error) {
          patchState(store, { archiveStatus: 'error', archiveProblem: asProblem(error) });
          return false;
        }
      },
    };
  }),
);
