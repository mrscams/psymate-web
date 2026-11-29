import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { CursorPage, failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { InvoiceFile, InvoicesApi } from './invoices.api';
import { InvoiceFilters, InvoiceSummary, NO_FILTERS, toQuery } from './invoices.model';

/** Écriture ou lecture refusée depuis une ligne : l'écran l'affiche au-dessus de la liste. */
export interface InvoiceActionProblem {
  action: 'remove' | 'duplicate' | 'pdf';
  problem: ApiProblem;
}

interface InvoicesState {
  filters: InvoiceFilters;
  page: Loadable<CursorPage<InvoiceSummary>>;
  /** Curseur de la page affichée (null : la première). */
  cursor: string | null;
  /** Pile des curseurs des pages précédentes (« Précédent »). */
  previous: (string | null)[];
  /**
   * Liste d'un patient : a-t-il au moins un brouillon ? (« Brouillons » n'est proposé que s'il en a,
   * fiche 38). Null hors de la liste d'un patient ou tant que ce n'est pas lu.
   */
  drafts: boolean | null;
  action: InvoiceActionProblem | null;
}

const initialState: InvoicesState = {
  filters: NO_FILTERS,
  page: idle(),
  cursor: null,
  previous: [],
  drafts: null,
  action: null,
};

/**
 * Liste des factures (fiche 33 ; liste filtrée sur un patient, fiche 38). Une instance par page.
 * Les lignes sont dans l'ordre du serveur (brouillons d'abord, puis date d'émission décroissante) :
 * le store ne trie ni ne filtre rien. Pagination par pile de curseurs (Précédent · Suivant), comme
 * la liste des patients. Après une écriture, la page affichée est relue.
 */
export const InvoicesStore = signalStore(
  withState(initialState),
  withComputed(({ page, previous }) => ({
    items: computed(() => page().data?.items ?? []),
    hasNext: computed(() => (page().data?.nextCursor ?? null) !== null),
    hasPrevious: computed(() => previous().length > 0),
  })),
  withMethods((store, api = inject(InvoicesApi)) => {
    let request = 0;
    let draftProbe = 0;

    /**
     * Lit la page de `cursor` ; la pile et le curseur ne changent qu'une fois la page arrivée (un
     * échec laisse la page affichée, avec son bandeau). Une réponse dépassée est ignorée.
     */
    async function fetchPage(cursor: string | null, previous: (string | null)[]): Promise<boolean> {
      const ticket = ++request;
      patchState(store, { page: loading(store.page()) });
      try {
        const page = await api.list(toQuery(store.filters()), cursor);
        if (ticket !== request) return false;
        patchState(store, { page: loaded(page), cursor, previous });
        return true;
      } catch (error) {
        if (ticket === request) patchState(store, { page: failed(asProblem(error), store.page()) });
        return false;
      }
    }

    /** Liste d'un patient : un brouillon au moins ? (une ligne, statut draft). */
    async function probeDrafts(): Promise<void> {
      const patientId = store.filters().patientId;
      const ticket = ++draftProbe;
      if (!patientId) {
        patchState(store, { drafts: null });
        return;
      }
      try {
        const page = await api.list({ patientId, status: 'draft' }, null, 1);
        if (ticket === draftProbe) patchState(store, { drafts: page.items.length > 0 });
      } catch {
        // Sans réponse, « Brouillons » reste proposé.
        if (ticket === draftProbe) patchState(store, { drafts: null });
      }
    }

    /** Relit la page affichée ; si elle est devenue vide et qu'une page précède, recule d'une page. */
    async function reload(): Promise<void> {
      void probeDrafts();
      const ok = await fetchPage(store.cursor(), store.previous());
      if (ok && store.items().length === 0 && store.previous().length > 0) {
        const stack = store.previous();
        await fetchPage(stack[stack.length - 1], stack.slice(0, -1));
      }
    }

    return {
      /**
       * Filtres de l'URL : première page, pile vidée. Le contenu précédent reste affiché (grisé)
       * pendant la lecture, sauf quand on change de patient.
       */
      async load(filters: InvoiceFilters): Promise<void> {
        const patientChanged = filters.patientId !== store.filters().patientId;
        patchState(store, {
          filters,
          action: null,
          ...(patientChanged ? { page: idle(), drafts: null } : {}),
        });
        if (patientChanged) void probeDrafts();
        await fetchPage(null, []);
      },

      reload,

      /** « Suivant » : page de nextCursor, le curseur courant est empilé. */
      async next(): Promise<void> {
        const nextCursor = store.page().data?.nextCursor ?? null;
        if (nextCursor === null || store.page().status === 'loading') return;
        await fetchPage(nextCursor, [...store.previous(), store.cursor()]);
      },

      /** « Précédent » : le dernier curseur empilé est dépilé. */
      async previousPage(): Promise<void> {
        const stack = store.previous();
        if (stack.length === 0 || store.page().status === 'loading') return;
        await fetchPage(stack[stack.length - 1], stack.slice(0, -1));
      },

      /**
       * Supprime un brouillon (DELETE, 204), puis relit la page. Un brouillon déjà supprimé (404)
       * est relu sans message ; un brouillon émis entre-temps (409 INVOICE_ISSUED) est relu avec
       * l'avertissement. Rend true si la liste a changé (et qu'il faut relire les chiffres).
       */
      async remove(id: string): Promise<boolean> {
        patchState(store, { action: null });
        try {
          await api.remove(id);
        } catch (error) {
          const problem = asProblem(error);
          if (problem.status !== 404) {
            patchState(store, { action: { action: 'remove', problem } });
            if (problem.code !== 'INVOICE_ISSUED') return false;
          }
        }
        await reload();
        return true;
      },

      /** Duplique (POST …/duplicate) ; rend l'identifiant du brouillon créé, null en cas de refus. */
      async duplicate(id: string): Promise<string | null> {
        patchState(store, { action: null });
        try {
          return await api.duplicate(id);
        } catch (error) {
          patchState(store, { action: { action: 'duplicate', problem: asProblem(error) } });
          return null;
        }
      },

      /** Le PDF de la ligne, ou null en cas d'échec (le problème est gardé pour l'écran). */
      async pdf(id: string): Promise<InvoiceFile | null> {
        patchState(store, { action: null });
        try {
          return await api.pdf(id);
        } catch (error) {
          patchState(store, { action: { action: 'pdf', problem: asProblem(error) } });
          return null;
        }
      },
    };
  }),
);
