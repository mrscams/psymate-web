import { expect, test } from '@playwright/test';

import { signedInContext } from '../flux-5-timeline/timeline-data';
import { createAccount, signIn } from '../preferences/accounts';
import { SEED } from '../support/accounts';
import { expectNoAxeViolations } from '../support/axe';
import {
  canvas,
  crowdedFolder,
  emptySpot,
  enableProbe,
  graphReady,
  layoutMs,
  linksOf,
  nodeCount,
  onCanvasZone,
  pagePoint,
  point,
  smallFolder,
  zoom,
} from './graph-support';
import { API } from '../support/env';

// Vue graphe (M2-06, fiche 04, B4 écran 4, B3 flux 4 variante graphe), contre l'API locale (seed
// small, Mailpit), jamais de mock du backend. Les dossiers relus sont créés par l'API dans un
// compte jetable ; la mesure « 150 nœuds » lit un patient du seed sans rien y écrire.

test.describe('vue graphe', () => {
  test.describe.configure({ timeout: 120_000 });

  // @mesure : joué seul sur la machine, un worker (tools/e2e.mjs). En parallèle, layoutMs suivait la
  // charge des workers voisins (883 à 3 375 ms en CI pour le même code), pas l'application.
  test(
    '150 nœuds du seed : layout et pan/zoom mesurés (fluide), axe sur toute la page',
    { tag: '@mesure' },
    async ({ page }) => {
      // Le patient du seed dont le graphe (sans racine) est le plus grand : 150 nœuds en seed small.
      const api = await signedInContext(SEED.claire);
      const patients = (
        (await (await api.get(`${API}/api/patients`)).json()) as {
          items: { id: string }[];
        }
      ).items;
      let biggest = { id: '', nodes: 0 };
      for (const patient of patients) {
        const graph = (await (await api.get(`${API}/api/patients/${patient.id}/graph`)).json()) as {
          nodes: unknown[];
        };
        if (graph.nodes.length > biggest.nodes)
          biggest = { id: patient.id, nodes: graph.nodes.length };
      }
      await api.dispose();
      expect(biggest.nodes).toBeGreaterThanOrEqual(140);

      // Sans animation (prefers-reduced-motion) : la durée mesurée est celle du calcul du layout.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await enableProbe(page);
      await signIn(page, SEED.claire);
      const started = Date.now();
      // « Tout le dossier » : choix explicite (?root=all), plus l'arrivée par défaut (UX-B3).
      await page.goto(`/fr/patients/${biggest.id}/graph?root=all`);
      await graphReady(page, { count: biggest.nodes });
      const ready = Date.now() - started;
      const layout = (await layoutMs(page)) ?? -1;
      await expect(page.locator('.count')).toContainText(`${biggest.nodes} nœuds`);
      await expect(page.locator('.warning-note')).toContainText('étiquettes masquées');

      // Images pendant un déplacement (glisser le fond) puis un zoom à la molette.
      await page.evaluate(() => {
        const w = window as unknown as { pmFrames: number[]; pmRecording: boolean };
        w.pmFrames = [];
        w.pmRecording = true;
        let last = performance.now();
        const loop = (now: number) => {
          w.pmFrames.push(now - last);
          last = now;
          if (w.pmRecording) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      });
      // Le geste part du fond et finit, là où tourne la molette, sur la zone du canevas : ni l'un ni
      // l'autre sous la légende ou les boutons de zoom, quelle que soit la disposition du seed.
      const spot = await emptySpot(page, [{ dx: -120, dy: -40 }]);
      const anchor = (await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('pm-graph-canvas [data-node-id]');
        return el?.dataset['nodeId'] ?? null;
      }))!;
      const panStart = await pagePoint(page, anchor);
      await page.mouse.move(spot.x, spot.y);
      await page.mouse.down();
      await page.mouse.move(spot.x + 160, spot.y + 60, { steps: 40 });
      await page.mouse.move(spot.x - 120, spot.y - 40, { steps: 40 });
      await page.mouse.up();
      // Le glisser du fond a déplacé la vue du geste exactement. Attente du rendu : sous charge, la
      // dernière position n'est pas encore peinte au retour de mouse.up (−113 lu pour −120 en CI).
      const panned = async () => {
        const at = await pagePoint(page, anchor);
        return { dx: Math.round(at.x - panStart.x), dy: Math.round(at.y - panStart.y) };
      };
      await expect.poll(panned, { timeout: 5_000 }).toEqual({ dx: -120, dy: -40 });
      expect(await onCanvasZone(page, { x: spot.x - 120, y: spot.y - 40 })).toBe(true);
      const before = await zoom(page);
      let zoomedIn = before;
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, i < 6 ? -120 : 120);
        await page.waitForTimeout(30);
        if (i === 5) zoomedIn = await zoom(page);
      }
      const frames = await page.evaluate(() => {
        const w = window as unknown as { pmFrames: number[]; pmRecording: boolean };
        w.pmRecording = false;
        return w.pmFrames.slice(1);
      });
      // Six crans avant zooment ; les six crans arrière ramènent exactement au zoom de départ.
      expect(zoomedIn).toBeGreaterThan(before);
      expect(await zoom(page)).toBeCloseTo(before, 6);
      const sorted = [...frames].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const p95 = sorted[Math.floor(sorted.length * 0.95)];
      const fps = 1000 / (frames.reduce((sum, value) => sum + value, 0) / frames.length);
      const measure = {
        nodes: biggest.nodes,
        readyMs: ready,
        layoutMs: layout,
        frames: frames.length,
        medianFrameMs: Math.round(median * 10) / 10,
        p95FrameMs: Math.round(p95 * 10) / 10,
        maxFrameMs: Math.round(sorted.at(-1)! * 10) / 10,
        fps: Math.round(fps),
      };
      test
        .info()
        .annotations.push({ type: 'mesure-150-noeuds', description: JSON.stringify(measure) });
      console.log('Mesure graphe 150 nœuds :', JSON.stringify(measure));
      // Fluide : layout de 150 nœuds sous 2 s, une image médiane sous 34 ms (≥ 30 i/s) pendant le geste.
      expect(layout).toBeGreaterThan(0);
      expect(layout).toBeLessThan(2000);
      expect(median).toBeLessThan(34);

      await expectNoAxeViolations(page);
    },
  );

  test('glisser un nœud sur un autre : éditeur prérempli, lien manual/accepted, compteur à jour', async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 'm2-06.glisser', 'psychologist');
    const folder = await smallFolder(request);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);
    await graphReady(page, { count: 4 });
    await expect(page.locator('.count')).toHaveText('4 nœuds · 3 liens');
    await expectNoAxeViolations(page);

    // Événement → ressenti : glisser l'un sur l'autre (souris réelle sur le canevas).
    const from = await point(page, folder.event);
    const to = await point(page, folder.feeling);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 15 });
    await page.mouse.up();

    const dialog = page.locator('[role="dialog"]:has(pm-link-editor-panel)');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`link=${folder.event}`));
    await expect(dialog.locator('.card-name')).toHaveText("Entretien d'évaluation");
    await expect(dialog.getByRole('radio', { name: /Anxiété 8\/10/ })).toBeChecked();
    // Le nœud glissé est revenu à sa place.
    const back = await point(page, folder.event);
    expect(Math.hypot(back.x - from.x, back.y - from.y)).toBeLessThan(2);

    const relation = dialog.getByRole('group', { name: 'Relation', exact: true });
    await relation.getByRole('button', { name: 'déclenche', exact: true }).click();
    await expect(dialog.locator('.reading .sentence')).toHaveText(
      "Entretien d'évaluation déclenche Anxiété 8/10",
    );
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/api/entries/${folder.event}/links`),
    );
    await dialog.getByRole('button', { name: 'Enregistrer le lien', exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(dialog).toBeHidden();

    // Projection relue sans recharger la page : un lien de plus.
    await expect(page.locator('.count')).toHaveText('4 nœuds · 4 liens');
    const links = await linksOf(request, folder.event);
    expect(links).toContainEqual(
      expect.objectContaining({
        linkType: 'triggers',
        sourceId: folder.event,
        targetId: folder.feeling,
        provenance: 'manual',
        status: 'accepted',
      }),
    );
  });

  test('double-clic : la timeline sur l’entrée ; retour à l’onglet : zoom conservé', async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 'm2-06.timeline', 'psychologist');
    const folder = await smallFolder(request);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);
    await graphReady(page, { count: 4 });

    await canvas(page).getByRole('button', { name: 'Zoom avant' }).click();
    const zoomed = await zoom(page);

    const target = await point(page, folder.medication);
    const focusUrl = page.waitForURL(
      new RegExp(`/fr/patients/${folder.patientId}/timeline\\?focus=${folder.medication}`),
    );
    await page.mouse.dblclick(target.x, target.y);
    await focusUrl;
    // La timeline met la carte de l'entrée en évidence (focus), puis retire ?focus=.
    await expect(page.locator(`article[data-entry-id="${folder.medication}"]`)).toBeFocused({
      timeout: 15_000,
    });

    await page.keyboard.press('3');
    await expect(page).toHaveURL(
      new RegExp(`/fr/patients/${folder.patientId}/graph\\?root=${folder.situation}$`),
    );
    await graphReady(page, { count: 4 });
    await expect.poll(() => zoom(page)).toBeCloseTo(zoomed, 3);
    await expectNoAxeViolations(page);
  });

  test('liste équivalente : tableau des liens et détail, au clavier seulement ; axe sur toute la page', async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 'm2-06.liste', 'psychologist');
    const folder = await smallFolder(request);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);
    await graphReady(page, { count: 4 });

    const toggle = page.getByRole('button', { name: 'Liste des liens', exact: true });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const table = page.getByRole('table', {
      name: 'Liens du graphe (même contenu que le canevas)',
    });
    await expect(table.getByRole('row')).toHaveCount(4);
    await expect(
      table.getByRole('row').filter({ hasText: 'Sertraline 50 mg' }).getByRole('cell'),
    ).toHaveText(['Sertraline 50 mg', 'traite', 'Anxiété 8/10', 'manuel', 'accepté']);

    // Tab jusqu'à l'événement dans le tableau, Entrée : son détail, focus sur le titre, annonce.
    const eventButton = table.getByRole('button', { name: "Entretien d'évaluation" });
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      if (await eventButton.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(eventButton).toBeFocused();
    await page.keyboard.press('Enter');
    const detail = page.getByRole('complementary', { name: "Entretien d'évaluation" });
    await expect(detail).toBeVisible();
    await expect(detail.getByRole('heading', { level: 2 })).toBeFocused();
    await expect(page.locator('pm-graph-page p.sr-only[aria-live="polite"]')).toHaveText(
      "Entrée sélectionnée : Entretien d'évaluation, Événement",
    );
    await expect(detail.getByRole('heading', { level: 3 })).toHaveText('Liens de cette entrée · 1');

    // Les liens de cette entrée, en phrases : Tab puis Entrée mène à l'autre entrée.
    const sentence = detail.getByRole('button', { name: /déclenche Surcharge au travail/ });
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      if (await sentence.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(sentence).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('complementary', { name: 'Surcharge au travail' })).toBeVisible();

    await expectNoAxeViolations(page);
  });

  test('types de lien (G Q85) : légende et filtre des cinq types proposés, « lié à » en dernier', async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 'q112.graphe', 'psychologist');
    const folder = await smallFolder(request);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);
    await graphReady(page, { count: 4 });

    // Légende : un trait par type proposé, dans l'ordre du catalogue ; aucun type retiré (ce
    // dossier n'a aucun lien ancien, et l'API n'en crée plus).
    const lines = page
      .locator('pm-graph-legend')
      .getByRole('list', { name: 'Traits des liens' })
      .getByRole('listitem');
    await expect(lines).toHaveText([
      'trait plein : déclenche',
      'trait double : traite',
      'tirets longs : aggrave',
      'tirets courts : soulage',
      'pointillé sans flèche : lié à',
    ]);

    // Filtre « Liens » : « Tous les liens », puis les mêmes cinq types.
    await page.getByRole('button', { name: 'Liens : tous' }).click();
    const items = page.getByRole('menuitemcheckbox');
    await expect(items).toHaveText([
      /Tous les liens/,
      /déclenche/,
      /traite/,
      /aggrave/,
      /soulage/,
      /lié à/,
    ]);
    await expectNoAxeViolations(page);

    // « aggrave » seul : le graphe est relu avec ce filtre, gardé dans l'URL ; de la situation, il
    // ne reste que le ressenti qu'elle aggrave.
    for (const name of [/déclenche/, /traite/, /soulage/, /lié à/]) {
      await items.filter({ hasText: name }).click();
    }
    await expect(page).toHaveURL(/linkTypes=worsens(&|$)/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Liens : 1' })).toBeVisible();
    await expect(page.locator('.count')).toHaveText('2 nœuds · 1 liens');
    // La légende ne change pas : elle décrit les types du catalogue, pas le filtre.
    await expect(lines).toHaveCount(5);
    await expectNoAxeViolations(page);
  });

  test('lecture, sens et nom des liens : colonnes par type, de haut en bas, chronologie ; choix gardés dans l’URL', async ({
    page,
    request,
  }) => {
    const account = await createAccount(request, 'q58.lecture', 'psychologist');
    const folder = await smallFolder(request);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);
    await graphReady(page, { count: 4 });
    const titles = page.locator('pm-graph-canvas .band-label');
    const choice = (name: string) => page.getByRole('button', { name, exact: true });
    await expect(choice('Chaîne causale')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('Gauche → droite')).toHaveAttribute('aria-pressed', 'true');
    await expect(titles).toHaveCount(0);

    // Colonnes par type : toujours dans le même ordre, l'événement à gauche du médicament.
    await choice('Colonnes par type').click();
    await expect(page).toHaveURL(/reading=type/);
    await expect(titles).toHaveText([
      'Événements',
      'Situations',
      'Ressentis et notes',
      'Réponses · traitements, séances',
    ]);
    await expect
      .poll(
        async () => (await point(page, folder.event)).x < (await point(page, folder.medication)).x,
      )
      .toBe(true);

    // Haut → bas : les colonnes deviennent des rangées, l'événement au-dessus du médicament.
    await choice('Haut → bas').click();
    await expect(page).toHaveURL(/direction=down/);
    await expect
      .poll(
        async () => (await point(page, folder.event)).y < (await point(page, folder.medication)).y,
      )
      .toBe(true);

    // « Nom des liens » : cochée à l'arrivée, un nom par lien ; décochée, plus aucun nom.
    const names = page.locator('pm-graph-canvas .link-name');
    const linkNames = page.getByRole('checkbox', { name: 'Nom des liens' });
    await expect(linkNames).toBeChecked();
    await expect(names).toHaveCount(3);
    await linkNames.uncheck();
    await expect(page).toHaveURL(/names=off/);
    await expect(names).toHaveCount(0);

    await choice('Chronologie').click();
    await expect(page).toHaveURL(/reading=time/);
    await expect(titles).not.toHaveCount(0);
    await expect(page.locator('.count')).toHaveText('4 nœuds · 3 liens');
    await expectNoAxeViolations(page);

    // Rechargement : lecture et sens sont repris de l'URL.
    await page.reload();
    await graphReady(page, { count: 4 });
    await expect(choice('Chronologie')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice('Haut → bas')).toHaveAttribute('aria-pressed', 'true');
    await expect(linkNames).not.toBeChecked();
    await expect(names).toHaveCount(0);
  });

  test('super-nœud : au-delà de 150 nœuds, les ressentis sont regroupés et se déplient', async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const account = await createAccount(request, 'm2-06.groupe', 'psychologist');
    const members = 155;
    const folder = await crowdedFolder(request, members);
    await enableProbe(page);
    await signIn(page, account);
    await page.goto(`/fr/patients/${folder.patientId}/graph?root=${folder.situation}`);

    // Racine + un super-nœud (dans le canevas, plus son rattachement).
    await graphReady(page, { count: 2 });
    await expect(page.locator('.count')).toHaveText('2 nœuds · 0 liens');
    await expect(page.getByText('Graphe partiel', { exact: false })).toBeVisible();
    const groupId = `sn:${folder.situation}:feeling`;

    // Clic : le panneau du groupe ; « Déplier » (POST …/graph/expand).
    const at = await point(page, groupId);
    await page.mouse.click(at.x, at.y);
    const detail = page.getByRole('complementary', {
      name: `${members} ressentis regroupés · anxiété majoritaire`,
    });
    await expect(detail).toBeVisible();
    await expectNoAxeViolations(page);
    const expanded = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/graph/expand'),
    );
    // « Déplier » au clavier, depuis le tableau des groupes de la liste équivalente.
    const toggle = page.getByRole('button', { name: 'Liste des liens', exact: true });
    await toggle.focus();
    await page.keyboard.press('Enter');
    const groups = page.getByRole('table', { name: "Groupes d'entrées regroupées (à déplier)" });
    await expect(groups.getByRole('row')).toHaveCount(2);
    const expand = groups.getByRole('button', {
      name: `Déplier : ${members} ressentis regroupés · anxiété majoritaire`,
    });
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      if (await expand.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(expand).toBeFocused();
    await expectNoAxeViolations(page);
    await page.keyboard.press('Enter');
    expect((await expanded).status()).toBe(200);
    await expect(groups).toHaveCount(0);
    await expect(page.locator('.count')).toHaveText(`${members + 1} nœuds · ${members} liens`);
    await expect.poll(() => nodeCount(page)).toBe(members + 1);
    await expect(detail).toBeHidden();
  });
});
