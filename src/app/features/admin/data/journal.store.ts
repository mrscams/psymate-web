import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { AdminApi } from './admin.api';
import { AccountItem, JournalItem, JournalQuery } from './admin.model';
import { firstPageState, NumberedPage, numberedPager, PagedState } from './page-pager';

/**
 * Segments de type (fiche 22) traduits en filtre `kind` du contrat (égalité ou préfixe pointé) :
 * actes d'administration (admin.*), ouvertures de justificatifs, recours, annuaire.
 */
export const JOURNAL_CATEGORIES = {
  all: null,
  admin: 'admin',
  documents: 'admin.document_read',
  appeals: 'appeal',
  directory: 'directory',
} as const;
export type JournalCategory = keyof typeof JOURNAL_CATEGORIES;

export const JOURNAL_PERIODS = ['7d', '30d', 'all', 'custom'] as const;
export type JournalPeriod = (typeof JOURNAL_PERIODS)[number];

/** Filtres du journal, tels qu'ils sont dans l'URL (fiche 22 : filtres dans l'URL, combinables). */
export interface JournalFilters {
  category: JournalCategory;
  actorId: string | null;
  practitionerId: string | null;
  period: JournalPeriod;
  /** Jours AAAA-MM-JJ de la période personnalisée. */
  from: string | null;
  to: string | null;
}

export const DEFAULT_JOURNAL_FILTERS: JournalFilters = {
  category: 'all',
  actorId: null,
  practitionerId: null,
  period: '7d',
  from: null,
  to: null,
};

/** Bornes envoyées au serveur : 7 ou 30 derniers jours (instant UTC), ou les jours choisis. */
export function periodRange(
  filters: JournalFilters,
  now: Date = new Date(),
): { from: string | null; to: string | null } {
  switch (filters.period) {
    case '7d':
    case '30d': {
      const days = filters.period === '7d' ? 7 : 30;
      return { from: new Date(now.getTime() - days * 86_400_000).toISOString(), to: null };
    }
    case 'custom':
      return { from: filters.from, to: filters.to };
    default:
      return { from: null, to: null };
  }
}

function sameFilters(a: JournalFilters, b: JournalFilters): boolean {
  return (
    a.category === b.category &&
    a.actorId === b.actorId &&
    a.practitionerId === b.practitionerId &&
    a.period === b.period &&
    a.from === b.from &&
    a.to === b.to
  );
}

type JournalState = PagedState<NumberedPage<JournalItem>> & {
  filters: JournalFilters;
  /** Administrateurs, pour le filtre « Par ». */
  admins: Loadable<AccountItem[]>;
};

const initialState: JournalState = {
  filters: DEFAULT_JOURNAL_FILTERS,
  ...firstPageState<NumberedPage<JournalItem>>(),
  admins: idle(),
};

/**
 * Journal d'administration (fiche 22) : lecture seule, du plus récent au plus ancien, filtres
 * cumulables, une page de ADMIN_PAGE_SIZE lignes à la fois (numéros de page, G Q111 de l'API). Fourni par la
 * page.
 */
export const JournalStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    items: computed(() => store.page().data?.items ?? []),
    /** Lignes pour les filtres, toutes pages confondues. */
    total: computed(() => store.page().data?.total ?? 0),
  })),
  withMethods((store, api = inject(AdminApi)) => {
    /** Bornes de la période figées à la première page (les pages suivantes les supposent). */
    let range: { from: string | null; to: string | null } = { from: null, to: null };

    const pager = numberedPager<NumberedPage<JournalItem>>(
      store,
      (changes) => patchState(store, changes),
      (page) => {
        const filters = store.filters();
        const query: JournalQuery = {
          kind: JOURNAL_CATEGORIES[filters.category],
          actorId: filters.actorId,
          practitionerId: filters.practitionerId,
          from: range.from,
          to: range.to,
          page,
        };
        return api.journal(query);
      },
    );

    /**
     * Première page : la période glissante (7 ou 30 jours) part de maintenant, et s'arrête à
     * maintenant quand elle n'a pas de fin, pour que les événements arrivés ensuite ne décalent pas
     * les pages suivantes (pagination par numéro, G Q111 de l'API).
     */
    function first(): Promise<boolean> {
      const now = new Date();
      const period = periodRange(store.filters(), now);
      range = { from: period.from, to: period.to ?? now.toISOString() };
      return pager.first();
    }

    return {
      /** Relit la page affichée ; la première repart de maintenant. */
      reload(): Promise<boolean> {
        return store.pageNumber() === 1 ? first() : pager.reload();
      },
      goTo: pager.goTo,

      async setFilters(filters: JournalFilters): Promise<void> {
        if (sameFilters(filters, store.filters()) && store.page().status !== 'idle') return;
        patchState(store, { filters });
        await first();
      },

      /** Administrateurs (GET /api/admin/practitioners?role=admin), une fois par page. */
      async loadAdmins(): Promise<void> {
        if (store.admins().status === 'loaded' || store.admins().status === 'loading') return;
        patchState(store, { admins: loading(store.admins()) });
        try {
          const page = await api.accounts({
            q: '',
            status: null,
            role: 'admin',
            profession: null,
            page: 1,
            limit: 200,
          });
          patchState(store, { admins: loaded(page.items) });
        } catch (error) {
          patchState(store, { admins: failed(asProblem(error), store.admins()) });
        }
      },
    };
  }),
);
