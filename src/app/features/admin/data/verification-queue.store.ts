import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { idle } from '../../../shared/util';
import { AdminApi } from './admin.api';
import { QueueItem, QueueStatus, StatusCounts } from './admin.model';
import { firstPageState, NumberedPage, numberedPager, PagedState } from './page-pager';

type QueueState = PagedState<NumberedPage<QueueItem>> & {
  status: QueueStatus;
  /** Nombre de dossiers par statut (compteurs de GET /api/admin/practitioners) ; null si inconnu. */
  counts: StatusCounts | null;
};

const initialState: QueueState = {
  status: 'under_review',
  ...firstPageState<NumberedPage<QueueItem>>(),
  counts: null,
};

/**
 * File de vérification (fiche 20) : dossiers du plus ancien au plus récent, filtre En attente /
 * Complément demandé, une page de ADMIN_PAGE_SIZE dossiers à la fois (numéros de page). Le
 * total « À vérifier · n » vient des compteurs de la liste des comptes (la file n'en donne pas).
 * Fourni par la page.
 */
export const VerificationQueueStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    items: computed(() => store.page().data?.items ?? []),
    /** Dossiers de la file pour ce statut (réponse de la file, sinon compteurs des comptes). */
    total: computed(() => store.page().data?.total ?? store.counts()?.[store.status()] ?? null),
  })),
  withMethods((store, api = inject(AdminApi)) => {
    const pager = numberedPager<NumberedPage<QueueItem>>(
      store,
      (changes) => patchState(store, changes),
      (page) => api.queue(store.status(), page),
    );

    async function loadCounts(): Promise<void> {
      try {
        const page = await api.accounts({
          q: '',
          status: null,
          role: 'practitioner',
          profession: null,
          page: 1,
          limit: 1,
        });
        patchState(store, { counts: page.counts });
      } catch {
        // Le compteur est un complément : la file reste utilisable sans lui.
        patchState(store, { counts: null });
      }
    }

    return {
      /** Relit la page affichée et les compteurs (après une décision, ou pour réessayer). */
      reload(): Promise<boolean> {
        void loadCounts();
        return pager.reload();
      },

      goTo: pager.goTo,

      /** Filtre de la file ; la liste repart de la première page. */
      async setStatus(status: QueueStatus): Promise<void> {
        if (status === store.status() && store.page().status !== 'idle') return;
        patchState(store, { status, page: idle() });
        void loadCounts();
        await pager.first();
      },

      /** Dossier qui suit `id` dans la file affichée (ou le précédent s'il était le dernier). */
      neighbourOf(id: string): string | null {
        const items = store.page().data?.items ?? [];
        const index = items.findIndex((item) => item.practitionerId === id);
        if (index < 0) return items[0]?.practitionerId ?? null;
        return (items[index + 1] ?? items[index - 1])?.practitionerId ?? null;
      },
    };
  }),
);
