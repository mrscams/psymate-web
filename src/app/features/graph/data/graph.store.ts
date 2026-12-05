import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { GraphApi } from './graph.api';
import {
  DEFAULT_QUERY,
  GraphNode,
  GraphQuery,
  GraphSuperNode,
  GraphView,
  GraphViewport,
  isSuperNodeId,
  layoutKey,
  mergeExpansion,
  periodFrom,
  sameServerQuery,
  shownLinkTypes,
  visibleView,
  withSeenLinkTypes,
} from './graph.model';
import { LinkApi } from './link.api';
import { EntryLink, LinkEntry, LinkTypeCode, LinkTypeOption, SourceEntry } from './link.model';

/** Le détail d'un nœud sélectionné : l'entrée (GET /api/entries/{id}) et ses liens acceptés. */
export interface NodeDetail {
  entry: SourceEntry;
  links: EntryLink[];
}

/**
 * L'état rangé dans le shell (rememberTab) au départ de l'onglet et repris au retour (B2 : « Onglet
 * Graphe (zoom conservé) ») : la requête, le graphe reçu et ses dépliages, la sélection, le zoom
 * par racine.
 */
export interface GraphSnapshot {
  patientId: string;
  query: GraphQuery;
  graph: GraphView | null;
  expanded: string[];
  selectedId: string | null;
  viewports: Record<string, GraphViewport>;
}

interface GraphState {
  patientId: string | null;
  query: GraphQuery;
  graph: Loadable<GraphView>;
  /**
   * Racine (layoutKey) du graphe reçu : pendant la lecture d'une autre racine, le canevas garde
   * l'ancien graphe sous son ancienne clé, et ne le redispose qu'à l'arrivée du nouveau.
   */
  graphKey: string | null;
  /** Super-nœuds dépliés (POST …/graph/expand), redépliés après une relecture. */
  expanded: string[];
  /** Types de liens proposés (libellés, style de trait), lus une fois. */
  catalog: Loadable<LinkTypeOption[]>;
  /**
   * Types retirés de la saisie (G Q85, GET …/link-types?retired=true), lus avec le catalogue :
   * libellé et trait des liens anciens. Jamais proposés à la création.
   */
  retiredTypes: LinkTypeOption[];
  /**
   * Types de lien vus dans les graphes reçus de ce dossier : un type retiré déjà vu reste dans la
   * légende et dans le filtre, même quand le filtre courant l'écarte du graphe affiché.
   */
  seenLinkTypes: LinkTypeCode[];
  emotionLabels: Record<string, string>;
  /** Nœud sélectionné : une entrée (uuid) ou un super-nœud (sn:…). */
  selectedId: string | null;
  detail: Loadable<NodeDetail>;
  /** Super-nœud en cours de dépliage. */
  expandingId: string | null;
  expandProblem: ApiProblem | null;
  /** Zoom et position du canevas par racine (layoutKey). */
  viewports: Record<string, GraphViewport>;
  /**
   * Recherche de « Centré sur » dans tout le dossier (GET /api/patients/{id}/search, une page) :
   * idle sans texte, le sélecteur montre alors les entrées du graphe reçu.
   */
  rootSearch: Loadable<LinkEntry[]>;
}

const initialState: GraphState = {
  patientId: null,
  query: DEFAULT_QUERY,
  graph: idle(),
  graphKey: null,
  expanded: [],
  catalog: idle(),
  retiredTypes: [],
  seenLinkTypes: [],
  emotionLabels: {},
  selectedId: null,
  detail: idle(),
  expandingId: null,
  expandProblem: null,
  viewports: {},
  rootSearch: idle(),
};

/**
 * La vue graphe d'un dossier (fiche 04, B4 écran 4), fournie par la page : le voisinage reçu du
 * serveur (jamais recalculé ici), le filtre local des types d'entrées, la sélection et son détail,
 * le dépliage des super-nœuds, le zoom mémorisé par racine. Après une écriture
 * (lien, correction), le graphe est relu (`refresh`), le dernier graphe reste affiché pendant ce
 * temps et en cas d'erreur.
 */
export const GraphStore = signalStore(
  withState(initialState),
  withComputed((store) => ({
    /** Clé du zoom : celle du graphe affiché, sinon celle de la requête. */
    key: computed(() => store.graphKey() ?? layoutKey(store.query())),
    /** Le graphe montré : celui reçu, filtré par types d'entrées (la racine reste). */
    view: computed<GraphView | null>(() => {
      const data = store.graph().data;
      return data ? visibleView(data, store.query().types, store.query().root) : null;
    }),
    nodeIndex: computed(() => {
      const map = new Map<string, GraphNode>();
      for (const node of store.graph().data?.nodes ?? []) map.set(node.id, node);
      return map;
    }),
  })),
  withComputed((store) => ({
    counts: computed(() => {
      const view = store.view();
      return {
        nodes: (view?.nodes.length ?? 0) + (view?.superNodes.length ?? 0),
        edges: view?.edges.length ?? 0,
      };
    }),
    selectedNode: computed(() => {
      const id = store.selectedId();
      return id ? (store.nodeIndex().get(id) ?? null) : null;
    }),
    selectedGroup: computed<GraphSuperNode | null>(() => {
      const id = store.selectedId();
      if (!id || !isSuperNodeId(id)) return null;
      return store.graph().data?.superNodes.find((group) => group.id === id) ?? null;
    }),
    rootNode: computed(() => {
      const root = store.query().root;
      return root ? (store.nodeIndex().get(root) ?? null) : null;
    }),
    currentViewport: computed(() => store.viewports()[store.key()] ?? null),
    /** Trait de chaque type, types retirés compris (un lien ancien garde son trait). */
    lineStyles: computed(() => {
      const styles: Partial<Record<string, LinkTypeOption['lineStyle']>> = {};
      for (const type of [...(store.catalog().data ?? []), ...store.retiredTypes()]) {
        styles[type.code] = type.lineStyle;
      }
      return styles;
    }),
    /** Libellé de chaque type, types retirés compris (un lien ancien garde son libellé). */
    linkLabels: computed(() => {
      const labels: Record<string, string> = {};
      for (const type of [...(store.catalog().data ?? []), ...store.retiredTypes()]) {
        labels[type.code] = type.label;
      }
      return labels;
    }),
    /**
     * Types de la légende et du filtre : les types proposés, puis les types retirés que le graphe
     * de ce dossier contient (ou que le filtre de l'URL retient).
     */
    shownLinkTypes: computed(() =>
      shownLinkTypes(
        store.catalog().data ?? [],
        store.retiredTypes(),
        store.seenLinkTypes(),
        store.query().linkTypes,
      ),
    ),
  })),
  withMethods((store, api = inject(GraphApi), links = inject(LinkApi)) => {
    let graphSeq = 0;
    let detailSeq = 0;
    let rootSearchSeq = 0;

    /** Le catalogue ne dépend pas du dossier : il est gardé quand le dossier change. */
    function keptCatalog(): Pick<GraphState, 'catalog' | 'retiredTypes'> {
      return { catalog: store.catalog(), retiredTypes: store.retiredTypes() };
    }

    async function loadCatalog(force = false): Promise<void> {
      if (!force && (store.catalog().status === 'loaded' || store.catalog().status === 'loading'))
        return;
      patchState(store, { catalog: loading(store.catalog()) });
      try {
        const [active, retired] = await Promise.all([links.linkTypes(), links.retiredLinkTypes()]);
        patchState(store, { catalog: loaded(active), retiredTypes: retired });
      } catch (error) {
        patchState(store, { catalog: failed(asProblem(error), store.catalog()) });
      }
    }

    /** `force` : relecture après une écriture (une émotion personnalisée a pu être créée). */
    async function loadEmotions(force = false): Promise<void> {
      if (!force && Object.keys(store.emotionLabels()).length) return;
      try {
        patchState(store, { emotionLabels: await api.emotionLabels() });
      } catch {
        // Sans libellés, le code de l'émotion s'affiche : rien de bloquant.
      }
    }

    /** Lit le graphe de la requête courante, puis redéplie les super-nœuds dépliés. */
    async function fetchGraph(): Promise<void> {
      const patientId = store.patientId();
      if (!patientId) return;
      const seq = ++graphSeq;
      const query = store.query();
      patchState(store, { graph: loading(store.graph()) });
      try {
        let view = await api.neighbourhood(patientId, {
          root: query.root,
          depth: query.depth,
          linkTypes: query.linkTypes,
          from: periodFrom(query.period, new Date()),
        });
        const expanded: string[] = [];
        for (const id of store.expanded()) {
          if (!view.superNodes.some((group) => group.id === id)) continue;
          try {
            view = mergeExpansion(view, id, await api.expand(patientId, id));
            expanded.push(id);
          } catch {
            // Le groupe reste replié ; « Déplier » le redemandera.
          }
        }
        if (seq !== graphSeq) return;
        patchState(store, {
          graph: loaded(view),
          graphKey: layoutKey(query),
          expanded,
          seenLinkTypes: withSeenLinkTypes(store.seenLinkTypes(), view.edges),
        });
        const selected = store.selectedId();
        if (selected && !stillThere(view, selected)) {
          patchState(store, { selectedId: null, detail: idle() });
        }
      } catch (error) {
        if (seq !== graphSeq) return;
        patchState(store, { graph: failed(asProblem(error), store.graph()) });
      }
    }

    function stillThere(view: GraphView, id: string): boolean {
      return isSuperNodeId(id)
        ? view.superNodes.some((group) => group.id === id)
        : view.nodes.some((node) => node.id === id);
    }

    async function loadDetail(entryId: string): Promise<void> {
      const seq = ++detailSeq;
      patchState(store, { detail: loading(store.detail()) });
      try {
        const [entry, list] = await Promise.all([links.entry(entryId), links.linksOf(entryId)]);
        if (seq !== detailSeq) return;
        patchState(store, { detail: loaded({ entry, links: list }) });
      } catch (error) {
        if (seq !== detailSeq) return;
        patchState(store, { detail: failed(asProblem(error), store.detail()) });
      }
    }

    return {
      /**
       * Racine par défaut (UX-B3) quand l'URL n'en donne pas : la situation en cours la plus liée
       * (null : tout le dossier, aussi quand la synthèse est illisible). Un autre dossier repart de
       * zéro (le bloc graphe reste « en chargement ») ; la page écrit ensuite la racine dans l'URL,
       * qui lance `load`.
       */
      async resolveDefaultRoot(patientId: string): Promise<string | null> {
        if (store.patientId() !== patientId) {
          patchState(store, { ...initialState, ...keptCatalog(), patientId });
        }
        try {
          return await api.defaultRoot(patientId);
        } catch {
          return null;
        }
      },

      /**
       * « Centré sur » : cherche une entrée dans tout le dossier (une page de 20, la plus récente
       * d'abord) ; sans texte, rien n'est lu. Seule la dernière réponse compte.
       */
      async searchRoots(q: string): Promise<void> {
        const patientId = store.patientId();
        const text = q.trim();
        const seq = ++rootSearchSeq;
        if (!patientId || !text) {
          patchState(store, { rootSearch: idle() });
          return;
        }
        patchState(store, { rootSearch: loading(store.rootSearch()) });
        try {
          const found = await links.targets(patientId, { q: text, type: null });
          if (seq === rootSearchSeq) patchState(store, { rootSearch: loaded(found) });
        } catch (error) {
          if (seq === rootSearchSeq) {
            patchState(store, { rootSearch: failed(asProblem(error), store.rootSearch()) });
          }
        }
      },

      /**
       * Le graphe d'un dossier pour une requête (URL). Un autre dossier repart de zéro ; un simple
       * changement du filtre des types d'entrées ne relit rien (filtre local) ; sinon le graphe est
       * relu, le précédent restant affiché pendant la lecture.
       */
      async load(patientId: string, query: GraphQuery): Promise<void> {
        if (store.patientId() !== patientId) {
          patchState(store, { ...initialState, ...keptCatalog(), patientId, query });
        } else if (store.graph().status !== 'idle' && sameServerQuery(store.query(), query)) {
          patchState(store, { query });
          return;
        } else {
          patchState(store, { query, expanded: [], expandProblem: null });
        }
        void loadCatalog();
        void loadEmotions();
        await fetchGraph();
      },

      /**
       * Reprend l'état rangé dans le shell au retour sur l'onglet : rien ne bouge (zoom,
       * sélection), puis le graphe est relu sans être vidé (un lien posé ailleurs apparaît).
       */
      async restore(snapshot: GraphSnapshot): Promise<void> {
        patchState(store, {
          ...initialState,
          ...keptCatalog(),
          seenLinkTypes: withSeenLinkTypes([], snapshot.graph?.edges ?? []),
          patientId: snapshot.patientId,
          query: snapshot.query,
          graph: snapshot.graph ? loaded(snapshot.graph) : idle(),
          graphKey: snapshot.graph ? layoutKey(snapshot.query) : null,
          expanded: snapshot.expanded,
          selectedId: snapshot.selectedId,
          viewports: snapshot.viewports,
        });
        void loadCatalog();
        void loadEmotions();
        const selected = snapshot.selectedId;
        if (selected && !isSuperNodeId(selected)) void loadDetail(selected);
        await fetchGraph();
      },

      /** Relit le graphe (après un lien, une correction) et le détail du nœud sélectionné. */
      async refresh(): Promise<void> {
        const selected = store.selectedId();
        if (selected && !isSuperNodeId(selected)) void loadDetail(selected);
        void loadEmotions(true);
        await fetchGraph();
      },

      /** « Réessayer » de l'état erreur du graphe. */
      async retry(): Promise<void> {
        await fetchGraph();
      },

      async retryCatalog(): Promise<void> {
        await loadCatalog(true);
      },

      /** Sélection d'un nœud (canevas, liste équivalente) : le détail de l'entrée est lu. */
      select(id: string | null): void {
        if (store.selectedId() === id) return;
        patchState(store, { selectedId: id, expandProblem: null });
        if (!id || isSuperNodeId(id)) {
          detailSeq++;
          patchState(store, { detail: idle() });
          return;
        }
        void loadDetail(id);
      },

      async retryDetail(): Promise<void> {
        const id = store.selectedId();
        if (id && !isSuperNodeId(id)) await loadDetail(id);
      },

      /**
       * « Déplier » un super-nœud (POST …/graph/expand) : ses membres et leurs liens remplacent le
       * groupe. 404 SUPER_NODE_NOT_FOUND : le graphe est relu (le groupe n'existe plus).
       */
      async expandGroup(superNodeId: string): Promise<boolean> {
        const patientId = store.patientId();
        const view = store.graph().data;
        if (!patientId || !view || store.expandingId()) return false;
        patchState(store, { expandingId: superNodeId, expandProblem: null });
        try {
          const expansion = await api.expand(patientId, superNodeId);
          const current = store.graph().data ?? view;
          const merged = mergeExpansion(current, superNodeId, expansion);
          patchState(store, {
            expandingId: null,
            graph: loaded(merged),
            seenLinkTypes: withSeenLinkTypes(store.seenLinkTypes(), merged.edges),
            expanded: [...store.expanded(), superNodeId],
            selectedId: store.selectedId() === superNodeId ? null : store.selectedId(),
          });
          return true;
        } catch (error) {
          const problem = asProblem(error);
          patchState(store, { expandingId: null, expandProblem: problem });
          if (problem.code === 'SUPER_NODE_NOT_FOUND') void fetchGraph();
          return false;
        }
      },

      /** Zoom et position du canevas pour une racine (suivis au fil des gestes). */
      rememberViewport(key: string, viewport: GraphViewport): void {
        patchState(store, { viewports: { ...store.viewports(), [key]: viewport } });
      },

      /** « Recentrer » : le zoom rangé pour la racine est oublié, le graphe est ajusté à la zone. */
      forgetLayout(key: string): void {
        const viewports = { ...store.viewports() };
        delete viewports[key];
        patchState(store, { viewports });
      },

      /** L'état à ranger dans le shell (rememberTab) au départ de l'onglet. */
      snapshot(): GraphSnapshot | null {
        const patientId = store.patientId();
        if (!patientId) return null;
        return {
          patientId,
          query: store.query(),
          graph: store.graph().data,
          expanded: store.expanded(),
          selectedId: store.selectedId(),
          viewports: store.viewports(),
        };
      },
    };
  }),
);

export type GraphStore = InstanceType<typeof GraphStore>;
