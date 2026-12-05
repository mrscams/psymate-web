import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { AdminApi } from './admin.api';
import { AccountPage, AccountRole, CountedStatus, Profession } from './admin.model';
import { firstPageState, numberedPager, PagedState } from './page-pager';

/** Filtres de la liste, repris dans l'URL (fiche 21). */
export interface PractitionerFilters {
  q: string;
  status: CountedStatus | null;
  role: AccountRole | null;
  profession: Profession | null;
}

export const DEFAULT_FILTERS: PractitionerFilters = {
  q: '',
  status: null,
  role: 'practitioner',
  profession: null,
};

type PractitionersState = PagedState<AccountPage> & { filters: PractitionerFilters };

const initialState: PractitionersState = {
  filters: DEFAULT_FILTERS,
  ...firstPageState<AccountPage>(),
};

function sameFilters(a: PractitionerFilters, b: PractitionerFilters): boolean {
  return a.q === b.q && a.status === b.status && a.role === b.role && a.profession === b.profession;
}

/**
 * Comptes (fiche 21) : recherche, statut, rôle, profession, compteurs par statut, une page de
 * ADMIN_PAGE_SIZE comptes à la fois (numéros de page, G Q111 de l'API). Suspendre et réactiver relisent la
 * page affichée (le serveur dit le nouveau statut). Fourni par la page.
 */
export const PractitionersStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    items: computed(() => store.page().data?.items ?? []),
    counts: computed(() => store.page().data?.counts ?? null),
    /** Comptes pour tous les filtres, statut compris, toutes pages confondues. */
    total: computed(() => store.page().data?.total ?? 0),
  })),
  withMethods((store, api = inject(AdminApi)) => {
    const pager = numberedPager<AccountPage>(
      store,
      (changes) => patchState(store, changes),
      (page) => api.accounts({ ...store.filters(), page }),
    );

    return {
      reload: pager.reload,
      goTo: pager.goTo,

      /** Filtres venus de l'URL ; repart de la première page s'ils changent (ou au premier passage). */
      async setFilters(filters: PractitionerFilters): Promise<void> {
        if (sameFilters(filters, store.filters()) && store.page().status !== 'idle') return;
        patchState(store, { filters });
        await pager.first();
      },

      /** POST …/suspend ; null si fait (liste relue), sinon le problème pour la boîte de dialogue. */
      async suspend(id: string, reason: string): Promise<ApiProblem | null> {
        try {
          await api.suspend(id, reason);
        } catch (error) {
          return asProblem(error);
        }
        await pager.reload();
        return null;
      },

      /** POST …/reactivate ; null si fait (liste relue). */
      async reactivate(id: string, reason: string): Promise<ApiProblem | null> {
        try {
          await api.reactivate(id, reason);
        } catch (error) {
          return asProblem(error);
        }
        await pager.reload();
        return null;
      },
    };
  }),
);
