import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';

import { asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { InvoiceDraftApi } from './invoice-draft.api';
import { PatientChoice } from './invoice-draft.model';

interface PatientSearchState {
  /** Résultats de la recherche (idle tant que rien n'est tapé). */
  results: Loadable<PatientChoice[]>;
}

/**
 * Recherche des patients actifs (`GET /api/patients?q=&archived=false`) du champ Patient de
 * l'éditeur (fiche 35), sur le modèle du sélecteur de l'agenda (fiche 15b), sans l'importer. Une
 * réponse dépassée par une recherche plus récente est ignorée.
 */
export const BillingPatientSearchStore = signalStore(
  withState<PatientSearchState>({ results: idle<PatientChoice[]>() }),
  withMethods((store, api = inject(InvoiceDraftApi)) => {
    let ticket = 0;
    return {
      async search(query: string): Promise<void> {
        const current = ++ticket;
        if (!query.trim()) {
          patchState(store, { results: idle() });
          return;
        }
        patchState(store, { results: loading(store.results()) });
        try {
          const results = await api.searchPatients(query);
          if (current === ticket) patchState(store, { results: loaded(results) });
        } catch (error) {
          if (current === ticket) patchState(store, { results: failed(asProblem(error)) });
        }
      },
      clear(): void {
        ticket++;
        patchState(store, { results: idle() });
      },
    };
  }),
);
