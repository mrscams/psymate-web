import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { BillingSummaryApi } from './billing-summary.api';
import { BillingSummary, PatientBilling } from './billing-summary.model';

interface BillingSummaryState {
  /** Bandeau du cabinet ; il porte aussi le compteur de l'onglet « À facturer ». */
  summary: Loadable<BillingSummary>;
  /** Carte du patient de la liste filtrée (`?patient=`). */
  patient: Loadable<PatientBilling>;
  patientId: string | null;
}

const initialState: BillingSummaryState = {
  summary: idle(),
  patient: idle(),
  patientId: null,
};

/**
 * Chiffres de la facturation (fiches 33 et 38). Fourni par le cadre du module (BillingPage) : son
 * en-tête (compteur de « À facturer ») et les pages des onglets partagent la même instance, que
 * chaque entrée dans le module recharge. Chaque bloc a son propre état : l'erreur du bandeau
 * n'empêche pas la liste, celle de la carte non plus. Après une écriture, `refresh()` relit ce qui
 * est affiché ; rien n'est recalculé ici.
 */
export const BillingSummaryStore = signalStore(
  withState(initialState),
  withComputed(({ summary, patient }) => ({
    /** Séances à facturer (serveur) ; null tant que le bandeau n'est pas lu. */
    billableCount: computed(() => summary().data?.billableCount ?? null),
    /** La carte lue, ou null. */
    card: computed(() => patient().data),
  })),
  withMethods((store, api = inject(BillingSummaryApi)) => {
    let summaryTicket = 0;
    let patientTicket = 0;

    async function loadSummary(): Promise<void> {
      const ticket = ++summaryTicket;
      patchState(store, { summary: loading(store.summary()) });
      try {
        const summary = await api.summary();
        if (ticket === summaryTicket) patchState(store, { summary: loaded(summary) });
      } catch (error) {
        if (ticket === summaryTicket) {
          patchState(store, { summary: failed(asProblem(error), store.summary()) });
        }
      }
    }

    /** Carte du patient ; rend le problème (404 : patient inconnu), null sinon. */
    async function loadPatient(id: string): Promise<ApiProblem | null> {
      const ticket = ++patientTicket;
      const previous = store.patientId() === id ? store.patient() : undefined;
      patchState(store, { patientId: id, patient: loading(previous) });
      try {
        const card = await api.patient(id);
        if (ticket === patientTicket) patchState(store, { patient: loaded(card) });
        return null;
      } catch (error) {
        const problem = asProblem(error);
        if (ticket === patientTicket) patchState(store, { patient: failed(problem, previous) });
        return problem;
      }
    }

    return {
      loadSummary,
      loadPatient,

      /** Le filtre sur un patient est retiré : la carte n'existe plus. */
      clearPatient(): void {
        patientTicket++;
        patchState(store, { patientId: null, patient: idle() });
      },

      /** « Réessayer » de la carte. */
      async retryPatient(): Promise<void> {
        const id = store.patientId();
        if (id) await loadPatient(id);
      },

      /** Après une écriture (suppression d'un brouillon…) : bandeau et carte relus. */
      async refresh(): Promise<void> {
        const id = store.patientId();
        await Promise.all([loadSummary(), id ? loadPatient(id) : Promise.resolve(null)]);
      },
    };
  }),
);
