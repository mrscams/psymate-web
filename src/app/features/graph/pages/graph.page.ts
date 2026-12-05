import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router } from '@angular/router';

import { formatLocale } from '../../../core/i18n';
import { ShortcutService } from '../../../core/shortcuts';
import {
  ENTRY_TYPES,
  EntryType,
  entryTitle,
  entryTypeLabel,
  StateAction,
  StateComponent,
} from '../../../shared/ui';
import { StateKind, stateKind } from '../../../shared/util';
import { ENTRY_QUERY_PARAM, openEntryEditor } from '../../entries';
import { PatientShellStore } from '../../patient-shell';
import {
  DEFAULT_DEPTH,
  GRAPH_DEPTHS,
  GRAPH_DIRECTIONS,
  GRAPH_PERIODS,
  GRAPH_READINGS,
  GraphDepth,
  GraphDirection,
  GraphPeriod,
  GraphQuery,
  GraphReading,
  GraphViewportChange,
  hasGraphParams,
  isEmptyGraph,
  isSuperNodeId,
  LinkDrop,
  needsDefaultRoot,
  parseQuery,
  sameQuery,
  TIMELINE_FOCUS,
  toQueryParams,
} from '../data/graph.model';
import { GraphSnapshot, GraphStore } from '../data/graph.store';
import { LinkTypeCode } from '../data/link.model';
import { openLinkEditor } from '../link-editor.launcher';
import { GraphCanvasComponent } from '../ui/graph-canvas.component';
import { GraphDetailComponent } from '../ui/graph-detail.component';
import {
  columnLabel,
  directionLabel,
  graphProblemMessage,
  graphProblemTitle,
  groupLabel,
  isRetryable,
  isRootProblem,
  monthLabel,
  nodeDate,
  nodeName,
  periodLabel,
  readingLabel,
} from '../ui/graph-labels';
import { GraphLegendComponent } from '../ui/graph-legend.component';
import { GraphCanvasLabels, labelsShown } from '../ui/graph-scene';
import { GraphLinksTableComponent } from '../ui/graph-links-table.component';
import { RootChoice, RootOption, RootPickerComponent } from '../ui/root-picker.component';

/** Délai sans frappe avant la recherche de « Centré sur » dans le dossier. */
const ROOT_SEARCH_DEBOUNCE_MS = 250;

/**
 * Onglet 3 du dossier, /patients/:id/graph?root=&depth= (fiche 04, B4 écran 4) : barre d'outils
 * (centré sur, profondeur 1–3, lecture, sens, nom des liens, types d'entrées, liens, période, compteur, Recentrer, liste des
 * liens, Lier L), canevas chargé en @defer, panneau de détail du nœud sélectionné et liste
 * équivalente des liens (B7). Sans ?root=, le graphe se centre sur la situation en cours la plus
 * liée, en profondeur 2 (UX-B3) ; « Tout le dossier » s'écrit ?root=all. Glisser un nœud sur un autre ouvre l'éditeur de lien prérempli ;
 * double-clic : la timeline sur l'entrée (B2) ; un super-nœud se déplie. Racine, profondeur et
 * filtres vivent dans l'URL ; zoom et sélection sont rangés dans le shell au départ.
 */
@Component({
  selector: 'pm-graph-page',
  imports: [
    GraphCanvasComponent,
    GraphDetailComponent,
    GraphLegendComponent,
    GraphLinksTableComponent,
    MatMenuModule,
    RootPickerComponent,
    StateComponent,
  ],
  providers: [GraphStore],
  templateUrl: './graph.page.html',
  styleUrl: './graph.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GraphPage {
  protected readonly store = inject(GraphStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly shell = inject(PatientShellStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly shortcuts = inject(ShortcutService);
  private readonly detailPanel = viewChild(GraphDetailComponent);

  protected readonly depths = GRAPH_DEPTHS;
  protected readonly periods = GRAPH_PERIODS;
  protected readonly readings = GRAPH_READINGS;
  protected readonly directions = GRAPH_DIRECTIONS;
  protected readonly readingLabel = readingLabel;
  protected readonly directionLabel = directionLabel;
  protected readonly entryTypes = ENTRY_TYPES;
  protected readonly typeLabel = entryTypeLabel;
  protected readonly periodLabel = periodLabel;

  /** Liste équivalente des liens affichée (état d'écran). */
  protected readonly listOpen = signal(false);
  /** Incrémenté par « Recentrer » : le canevas ajuste le graphe à la zone. */
  protected readonly relayoutCount = signal(0);
  /** Page quittée : un éditeur fermé ensuite ne relit plus le graphe. */
  private destroyed = false;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly params = toSignal(this.route.queryParamMap);

  // ── Données dérivées ────────────────────────────────────────────────────────────────

  /** Avertissement de « Tout le dossier » dans « Centré sur » (UX-B3). */
  protected readonly allWarning = $localize`:Avertissement de l'option Tout le dossier@@graph.root.allWarning:jusqu'à 150 nœuds, étiquettes masquées`;
  protected readonly linkDisabledHint = $localize`:Pourquoi Lier est inactif dans la barre du graphe@@graph.toolbar.linkDisabled:Choisissez d'abord une entrée dans le graphe.`;

  /** Libellé de chaque type de lien, types retirés compris (liens anciens, G Q85). */
  protected readonly linkTypeLabels = this.store.linkLabels;

  /**
   * Choix du filtre « Liens » : les types proposés, dans l'ordre du catalogue, puis les types
   * retirés que le graphe du dossier contient. Un code de l'URL que le catalogue ne nomme pas
   * (catalogue illisible) reste listé sous son code, pour pouvoir être décoché.
   */
  protected readonly linkTypeOptions = computed(() => {
    const options = this.store
      .shownLinkTypes()
      .map((type) => ({ code: type.code, label: type.label }));
    for (const code of this.store.query().linkTypes) {
      if (!options.some((option) => option.code === code)) options.push({ code, label: code });
    }
    return options;
  });

  /** Nom de chaque entrée du graphe (liste équivalente, « Centré sur », annonce). */
  protected readonly names = computed(() => {
    const labels = this.store.emotionLabels();
    const names: Record<string, string> = {};
    for (const node of this.store.graph().data?.nodes ?? []) {
      names[node.id] = nodeName(node, labels, this.locale);
    }
    return names;
  });

  protected readonly canvasLabels = computed<GraphCanvasLabels>(() => {
    const labels = this.store.emotionLabels();
    const linkLabels = this.linkTypeLabels();
    return {
      name: (node) => nodeName(node, labels, this.locale),
      date: (node) => nodeDate(node.occurred, this.locale),
      type: entryTypeLabel,
      group: (group) => groupLabel(group, labels),
      link: (code) => linkLabels[code] ?? code,
      column: columnLabel,
      month: (key) => monthLabel(key, this.locale),
      proposed: $localize`:Étiquette d'un lien proposé (V2)@@graph.proposed:suggéré`,
    };
  });

  /**
   * Choix de « Centré sur » sans texte : les entrées du graphe reçu (le sélecteur les groupe par
   * type), les plus liées d'abord. Une entrée sans titre porte son titre de repli (UX-A5).
   */
  protected readonly rootOptions = computed<RootOption[]>(() => {
    const names = this.names();
    return [...(this.store.graph().data?.nodes ?? [])]
      .sort(
        (a, b) =>
          b.degree - a.degree ||
          (names[a.id] ?? '').localeCompare(names[b.id] ?? '', formatLocale(this.locale)),
      )
      .map((node) => ({
        id: node.id,
        type: node.type,
        name: names[node.id] ?? '',
        date: nodeDate(node.occurred, this.locale),
      }));
  });

  /** Résultats de la recherche du dossier pour le texte de « Centré sur ». */
  protected readonly remoteRootOptions = computed<RootOption[]>(() =>
    (this.store.rootSearch().data ?? []).map((entry) => ({
      id: entry.id,
      type: entry.type,
      name: entryTitle(
        { type: entry.type, title: entry.title, text: entry.excerpt, occurred: entry.occurredFrom },
        this.locale,
      ),
      date: nodeDate(entry.occurredFrom, this.locale),
    })),
  );

  /** La racine montrée par « Centré sur » ; null : tout le dossier. */
  protected readonly rootChoice = computed<RootChoice | null>(() => {
    const root = this.store.query().root;
    if (!root) return null;
    const node = this.store.rootNode();
    if (node) return { type: node.type, name: this.names()[node.id] ?? '' };
    const found = this.remoteRootOptions().find((option) => option.id === root);
    if (found) return { type: found.type, name: found.name };
    return { type: null, name: this.pendingRootLabel };
  });

  protected readonly periodText = computed(() => {
    const label = periodLabel(this.store.query().period);
    return $localize`:Filtre de période du graphe@@graph.filter.period:Période : ${label}:period:`;
  });

  /**
   * Avertissement de « Tout le dossier » (UX-B3) : au-delà de LABELS_MAX_NODES nœuds, les
   * étiquettes sont masquées ; centrer le graphe le rend lisible.
   */
  protected readonly wholeFolderNote = computed(() => {
    const view = this.store.view();
    if (this.store.query().root || !view || labelsShown(view)) return null;
    const count = view.nodes.length + view.superNodes.length;
    return $localize`:Avertissement du graphe de tout le dossier@@graph.wholeFolder.note:Tout le dossier : ${count}:count: nœuds, étiquettes masquées. Choisissez une entrée dans « Centré sur » pour lire le graphe.`;
  });

  /**
   * La case « Nom des liens » n'a d'effet que si les noms se lisent : au-delà de LABELS_MAX_NODES
   * nœuds ils sont masqués d'office (UX-B3), la case est alors inactive.
   */
  protected readonly linkNamesAvailable = computed(() => {
    const view = this.store.view();
    return !!view && labelsShown(view);
  });

  /** Source de « Lier » : l'entrée sélectionnée, sinon la racine. */
  protected readonly linkSource = computed(() => {
    const selected = this.store.selectedNode()?.id;
    return selected ?? this.store.query().root;
  });

  /**
   * Compteur seulement une fois le graphe lu : « 0 nœuds » pendant le chargement ou après une
   * erreur serait faux (planche 29). La région aria-live reste en place, vide.
   */
  protected readonly countText = computed(() => {
    if (!this.store.view()) return '';
    const { nodes, edges } = this.store.counts();
    return $localize`:Compteur du graphe@@graph.count:${nodes}:nodes: nœuds · ${edges}:edges: liens`;
  });

  protected readonly canvasLabel = computed(() => {
    const { nodes, edges } = this.store.counts();
    return $localize`:Nom accessible du canevas du graphe@@graph.canvas.label:Graphe des liens : ${nodes}:nodes: nœuds, ${edges}:edges: liens. Le bouton « Liste des liens » en donne la version texte.`;
  });

  protected readonly typesText = computed(() => {
    const types = this.store.query().types;
    if (!types.length) {
      return $localize`:Filtre des types d'entrées, tous@@graph.filter.typesAll:Types d'entrées : tous`;
    }
    const count = types.length;
    return $localize`:Filtre des types d'entrées, nombre retenu@@graph.filter.typesSome:Types d'entrées : ${count}:count:`;
  });

  protected readonly linksText = computed(() => {
    const codes = this.store.query().linkTypes;
    if (!codes.length)
      return $localize`:Filtre des types de liens, tous@@graph.filter.linksAll:Liens : tous`;
    const count = codes.length;
    return $localize`:Filtre des types de liens, nombre retenu@@graph.filter.linksSome:Liens : ${count}:count:`;
  });

  // ── États ───────────────────────────────────────────────────────────────────────────

  /** Trois états du bloc graphe ; null : le canevas s'affiche (le précédent reste en erreur). */
  protected readonly graphState = computed<StateKind | null>(() => {
    const kind = stateKind(this.store.graph(), isEmptyGraph);
    if (kind) return kind;
    const view = this.store.view();
    return view && isEmptyGraph(view) ? 'empty' : null;
  });

  /** Vide parce que le filtre des types masque tout (le graphe reçu a des liens). */
  private readonly filteredEmpty = computed(() => {
    const data = this.store.graph().data;
    return !!data && !isEmptyGraph(data) && this.graphState() === 'empty';
  });

  protected readonly stateTitle = computed(() => {
    switch (this.graphState()) {
      case 'error':
        return graphProblemTitle(this.store.graph().problem);
      case 'empty':
        if (this.filteredEmpty()) {
          return $localize`:Graphe vide à cause du filtre des types@@graph.empty.filtered:Aucun lien entre les types d'entrées retenus`;
        }
        return this.store.query().root
          ? $localize`:Graphe vide autour d'une entrée@@graph.empty.root:Aucun lien autour de cette entrée`
          : $localize`:Graphe vide@@graph.empty.title:Les liens que vous créez apparaîtront ici`;
      default:
        return undefined;
    }
  });

  protected readonly stateMessage = computed(() => {
    switch (this.graphState()) {
      case 'error':
        return graphProblemMessage(this.store.graph().problem);
      case 'empty':
        return this.filteredEmpty()
          ? undefined
          : $localize`:Que faire quand le graphe est vide@@graph.empty.message:Liez deux entrées depuis la timeline ou l'éditeur d'entrée, ou glissez un nœud sur un autre.`;
      default:
        return undefined;
    }
  });

  protected readonly stateAction = computed<StateAction | undefined>(() => {
    const problem = this.store.graph().problem;
    switch (this.graphState()) {
      case 'error':
        // 404, 409 ou 422 sur root (DIFFERENT_PATIENT) : la racine est en cause, pas les filtres.
        if (isRootProblem(problem)) {
          return { label: this.wholeFolderLabel, handler: () => this.recenter(null) };
        }
        if (problem?.code === 'VALIDATION_FAILED') {
          return { label: this.resetFiltersLabel, handler: () => this.resetFilters() };
        }
        return isRetryable(problem) ? this.retryAction : undefined;
      case 'empty':
        return this.filteredEmpty()
          ? { label: this.allTypesLabel, handler: () => this.setTypes([]) }
          : { label: this.timelineLabel, handler: () => this.openTimeline(null) };
      default:
        return undefined;
    }
  });

  /** Relecture en échec alors que le dernier graphe reste affiché (B4 : « le dernier graphe reste »). */
  protected readonly staleError = computed(
    () => this.store.graph().status === 'error' && this.graphState() === null,
  );

  /** Titre de l'alerte de relecture en échec (l'état erreur du bloc, lui, n'est pas affiché). */
  protected readonly staleTitle = computed(() => graphProblemTitle(this.store.graph().problem));

  protected readonly refreshing = computed(
    () => this.store.graph().status === 'loading' && !!this.store.graph().data,
  );

  protected readonly catalogFailed = computed(() => this.store.catalog().status === 'error');

  protected readonly selectionAnnouncement = computed(() => {
    const group = this.store.selectedGroup();
    if (group) {
      const label = groupLabel(group, this.store.emotionLabels());
      return $localize`:Annonce de la sélection d'un super-nœud@@graph.announce.group:Groupe sélectionné : ${label}:label:`;
    }
    const node = this.store.selectedNode();
    if (!node) return '';
    const name = this.names()[node.id] ?? '';
    const type = entryTypeLabel(node.type);
    return $localize`:Annonce de la sélection d'un nœud@@graph.announce.node:Entrée sélectionnée : ${name}:name:, ${type}:type:`;
  });

  protected readonly hasSelection = computed(
    () => !!this.store.selectedNode() || !!this.store.selectedGroup(),
  );

  protected readonly retryAction: StateAction = {
    label: $localize`:Bouton de l'état erreur@@state.error.retry:Réessayer`,
    handler: () => void this.store.retry(),
  };
  protected readonly catalogRetry: StateAction = {
    label: $localize`:Bouton de l'état erreur@@state.error.retry:Réessayer`,
    handler: () => void this.store.retryCatalog(),
  };
  protected readonly catalogErrorTitle = $localize`:Types de liens illisibles dans le graphe@@graph.catalog.error:Impossible de charger les types de liens`;
  private readonly pendingRootLabel = $localize`:Racine pas encore lue@@graph.root.pending:Entrée choisie`;
  private readonly wholeFolderLabel = $localize`:Action qui centre le graphe sur tout le dossier@@graph.action.wholeFolder:Voir tout le dossier`;
  private readonly resetFiltersLabel = $localize`:Action qui remet les filtres du graphe par défaut@@graph.action.resetFilters:Filtres par défaut`;
  private readonly allTypesLabel = $localize`:Action qui montre tous les types d'entrées@@graph.action.allTypes:Montrer tous les types`;
  private readonly timelineLabel = $localize`:Action qui ouvre la timeline depuis le graphe vide@@graph.action.timeline:Ouvrir la timeline`;
  protected readonly loadingCanvasTitle = $localize`:Chargement du moteur du graphe@@graph.canvas.loading:Préparation du graphe…`;
  protected readonly canvasFailedTitle = $localize`:Le moteur du graphe ne s'est pas chargé@@graph.canvas.failed:Impossible d'afficher le graphe`;
  protected readonly canvasFailedMessage = $localize`:Que faire quand le moteur du graphe manque@@graph.canvas.failedMessage:Rechargez la page pour réessayer. La liste des liens reste disponible (bouton « Liste des liens »).`;
  protected readonly depthLabelId = 'graph-depth-label';
  protected readonly readingLabelId = 'graph-reading-label';
  protected readonly directionLabelId = 'graph-direction-label';

  constructor() {
    // Haut de l'onglet dans le document (en-tête, et en séance la barre de séance et le bloc de
    // saisie au-dessus, UX-S2) : le plateau et le détail prennent la hauteur restante de la fenêtre
    // (--graph-top), 480 px au moins. Relu quand la fenêtre change de taille et quand ce qui
    // précède change de hauteur (bloc déplié, indice, bandeau), comme la timeline (UX-G2c).
    const heightDestroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const host = this.host.nativeElement;
      const doc = host.ownerDocument;
      const view = doc.defaultView;
      if (!view) return;
      const update = () => {
        // Le haut mesuré est celui du plateau (ou du détail), pas de l'hôte : la barre d'outils du
        // graphe est entre les deux et compterait sinon dans la hauteur, faisant défiler la page.
        const anchor = host.querySelector<HTMLElement>('.board, .detail') ?? host;
        const top = Math.round(anchor.getBoundingClientRect().top + view.scrollY);
        const value = `${top}px`;
        if (host.style.getPropertyValue('--graph-top') !== value) {
          host.style.setProperty('--graph-top', value);
        }
      };
      update();
      view.addEventListener('resize', update);
      const observer =
        typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update());
      const ancestors: Element[] = [];
      for (let el = host.parentElement; el && el !== doc.body; el = el.parentElement) {
        ancestors.push(el);
      }
      const watch = () => {
        for (const el of ancestors) {
          for (let before = el.previousElementSibling; before;) {
            observer?.observe(before);
            before = before.previousElementSibling;
          }
        }
      };
      observer?.observe(doc.body);
      watch();
      const inserted =
        typeof MutationObserver === 'undefined'
          ? null
          : new MutationObserver(() => {
              update();
              watch();
            });
      for (const el of ancestors) {
        if (el.parentElement) inserted?.observe(el.parentElement, { childList: true });
      }
      heightDestroyRef.onDestroy(() => {
        view.removeEventListener('resize', update);
        observer?.disconnect();
        inserted?.disconnect();
      });
    });

    // Le patient (en-tête) et l'URL : premier chargement, reprise de l'état rangé, ou nouvelle requête.
    effect(() => {
      const patient = this.shell.patient();
      const params = this.params();
      if (!patient || !params) return;
      untracked(() => {
        const query = parseQuery(params);
        if (this.store.patientId() !== patient.id) {
          const recalled = this.shell.recallTab<GraphSnapshot>('graph');
          const snapshot = recalled?.patientId === patient.id ? recalled : undefined;
          // Repris : l'état ne vit plus que dans le GraphStore (rangé à nouveau au départ).
          if (recalled) this.shell.rememberTab<GraphSnapshot | undefined>('graph', undefined);
          if (snapshot && (!hasGraphParams(params) || sameQuery(snapshot.query, query))) {
            void this.store.restore(snapshot);
            this.navigate(snapshot.query, true);
            return;
          }
        }
        // Sans ?root= : la racine par défaut (situation en cours la plus liée), écrite dans l'URL.
        if (needsDefaultRoot(params)) {
          void this.pickDefaultRoot(patient.id, query);
          return;
        }
        if (
          this.store.patientId() !== patient.id ||
          this.store.graph().status === 'idle' ||
          !sameQuery(this.store.query(), query)
        ) {
          void this.store.load(patient.id, query);
        }
      });
    });

    // Une écriture dans le dossier (PatientShellStore.revision : entrée créée par N ou corrigée,
    // lien posé, séance clôturée) : le graphe est relu sans être vidé, d'où qu'elle vienne.
    let seen = untracked(() => this.shell.revision());
    effect(() => {
      const revision = this.shell.revision();
      if (revision === seen) return;
      seen = revision;
      untracked(() => {
        if (this.store.patientId()) void this.store.refresh();
      });
    });

    const destroyRef = inject(DestroyRef);
    // L : lie l'entrée ouverte (?entry=, comme le shell) ou, à défaut, l'entrée sélectionnée.
    destroyRef.onDestroy(
      this.shortcuts.register(
        'l',
        () => {
          const open = this.params()?.get(ENTRY_QUERY_PARAM);
          const entryId = open || this.linkSource();
          if (entryId) this.link(entryId);
        },
        $localize`:Aide des raccourcis, graphe@@shortcuts.graph.l:Lier l'entrée sélectionnée`,
      ),
    );

    // Départ de l'onglet : requête, graphe, zoom et sélection rangés dans le shell (B2).
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      if (this.searchTimer) clearTimeout(this.searchTimer);
      const snapshot = this.store.snapshot();
      if (snapshot) this.shell.rememberTab<GraphSnapshot>('graph', snapshot);
    });
  }

  /**
   * Racine par défaut (UX-B3) : la situation en cours la plus liée, sinon tout le dossier ; écrite
   * dans l'URL (sans nouvelle entrée d'historique), ce qui lance la lecture du graphe.
   */
  private async pickDefaultRoot(patientId: string, query: GraphQuery): Promise<void> {
    const root = await this.store.resolveDefaultRoot(patientId);
    if (this.destroyed || this.shell.patient()?.id !== patientId) return;
    const params = this.params();
    if (params && !needsDefaultRoot(params)) return;
    this.navigate({ ...query, root }, true);
  }

  // ── Barre d'outils ──────────────────────────────────────────────────────────────────

  /** Texte de « Centré sur » : recherche du dossier après 250 ms sans frappe. */
  protected searchRoots(text: string): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = null;
    if (!text.trim()) {
      void this.store.searchRoots('');
      return;
    }
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.store.searchRoots(text);
    }, ROOT_SEARCH_DEBOUNCE_MS);
  }

  protected setDepth(depth: GraphDepth): void {
    this.update({ depth });
  }

  /** Lecture et sens : affichage seulement, le graphe reçu est redisposé sans nouvelle requête. */
  protected setReading(reading: GraphReading): void {
    if (reading !== this.store.query().reading) this.update({ reading });
  }

  protected setDirection(direction: GraphDirection): void {
    if (direction !== this.store.query().direction) this.update({ direction });
  }

  /** Case « Nom des liens » : affichage seulement, écrit dans l'URL comme la lecture et le sens. */
  protected onLinkNames(event: Event): void {
    this.update({ linkNames: (event.target as HTMLInputElement).checked });
  }

  protected setPeriod(period: GraphPeriod): void {
    if (period !== this.store.query().period) this.update({ period });
  }

  /** « Lier L » de la barre : l'entrée sélectionnée, sinon la racine, est la source. */
  protected linkFromToolbar(): void {
    const source = this.linkSource();
    if (source) this.link(source);
  }

  protected typeChecked(type: EntryType): boolean {
    const types = this.store.query().types;
    return !types.length || types.includes(type);
  }

  protected toggleType(type: EntryType): void {
    this.setTypes(toggle(this.store.query().types, type, ENTRY_TYPES));
  }

  protected setTypes(types: EntryType[]): void {
    this.update({ types });
  }

  protected linkTypeChecked(code: LinkTypeCode): boolean {
    const codes = this.store.query().linkTypes;
    return !codes.length || codes.includes(code);
  }

  protected toggleLinkType(code: LinkTypeCode): void {
    const all = this.linkTypeOptions().map((option) => option.code);
    this.update({ linkTypes: toggle(this.store.query().linkTypes, code, all) });
  }

  protected setLinkTypes(linkTypes: LinkTypeCode[]): void {
    this.update({ linkTypes });
  }

  /** « Recentrer » : le graphe est ajusté à la zone (le zoom rangé pour cette racine est oublié). */
  protected relayout(): void {
    this.store.forgetLayout(this.store.key());
    this.relayoutCount.update((n) => n + 1);
  }

  protected toggleList(): void {
    this.listOpen.update((open) => !open);
  }

  // ── Canevas ─────────────────────────────────────────────────────────────────────────

  protected onSelect(id: string | null): void {
    this.store.select(id);
  }

  /** Double-clic : la timeline sur l'entrée (B2) ; sur un super-nœud, il se déplie. */
  protected onActivate(id: string): void {
    if (isSuperNodeId(id)) void this.store.expandGroup(id);
    else this.openTimeline(id);
  }

  /** Glisser A sur B : l'éditeur de lien s'ouvre avec A pour source et B pour cible (B3 flux 4). */
  protected onLinkDrop(drop: LinkDrop): void {
    this.link(drop.sourceId, drop.targetId);
  }

  /** Zoom et position, rangés sous la racine du graphe dessiné (pas celle d'une lecture en cours). */
  protected onViewport(change: GraphViewportChange): void {
    this.store.rememberViewport(change.key, change.viewport);
  }

  // ── Panneau de détail et liste équivalente ──────────────────────────────────────────

  /** Sélection depuis la liste équivalente ou une phrase du panneau : le focus va au panneau. */
  protected selectFromList(id: string): void {
    this.store.select(id);
    afterNextRender(() => this.detailPanel()?.focus(), { injector: this.injector });
  }

  protected closeDetail(): void {
    this.store.select(null);
  }

  protected recenter(id: string | null): void {
    this.update({ root: id }, false);
  }

  protected openTimeline(id: string | null): void {
    const patientId = this.store.patientId();
    if (!patientId) return;
    void this.router.navigate(['/patients', patientId, 'timeline'], {
      queryParams: id ? { [TIMELINE_FOCUS]: id } : {},
    });
  }

  /**
   * « Lier » (M2-04) : à la fermeture de l'éditeur (`?link=` retiré de l'URL), le shell note une
   * écriture et le graphe est relu (projection).
   */
  protected link(entryId: string, targetId: string | null = null): void {
    openLinkEditor(entryId, {
      injector: this.injector,
      patientName: this.shell.patient()?.displayName,
      targetId,
    });
  }

  /**
   * « Corriger » : l'éditeur d'entrée (une correction crée une version) ; l'écriture est notée au
   * dossier, qui fait relire le graphe et l'en-tête.
   */
  protected edit(entryId: string): void {
    const patientId = this.store.patientId();
    if (!patientId) return;
    const ref = openEntryEditor(patientId, { entryId, injector: this.injector });
    void ref?.closed.then((saved) => {
      if (saved) this.shell.noteWrite();
    });
  }

  protected expand(superNodeId: string): void {
    void this.store.expandGroup(superNodeId);
  }

  // ── URL ─────────────────────────────────────────────────────────────────────────────

  private resetFilters(): void {
    this.update({ linkTypes: [], types: [], period: 'all', depth: DEFAULT_DEPTH });
  }

  /** Nouvelle requête : l'URL change (l'effet relit) ; un filtre remplace l'entrée d'historique. */
  private update(change: Partial<GraphQuery>, replaceUrl = true): void {
    this.navigate({ ...this.store.query(), ...change }, replaceUrl);
  }

  private navigate(query: GraphQuery, replaceUrl: boolean): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toQueryParams(query),
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }
}

/** Coche ou décoche une valeur d'un filtre « vide = tout » ; tout coché redevient vide. */
function toggle<T>(current: readonly T[], value: T, all: readonly T[]): T[] {
  const base = current.length ? current : all;
  const next = base.includes(value) ? base.filter((item) => item !== value) : [...base, value];
  if (!next.length) return [...base];
  return next.length === all.length ? [] : all.filter((item) => next.includes(item));
}
