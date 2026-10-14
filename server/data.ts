import type { Project } from '../os';

const HOUR = 3600 * 1000;
const now = () => Date.now();

function todo(id: string, title: string, state: Project['todos'][number]['state']): Project['todos'][number] {
  return { id, title, state, tested_by: state === 'done' ? 'tester' : undefined };
}

/**
 * The seed data behind GET /api/device/:key/projects. Two projects with a mix
 * of Done, Timely and Overdue todos so progress and health both read.
 */
export const SAMPLE_PROJECTS: Project[] = [
  {
    id: 'proj-album',
    title: 'Musical inspiration for the album',
    due: now() + 34 * HOUR,
    target_finish: now() + 24 * HOUR,
    buffer_hours: 10,
    seed_ids: ['seed-1'],
    todos: [
      todo('t1', 'Collect reference tracks', 'done'),
      todo('t2', 'Map the album arc', 'done'),
      todo('t3', 'Draft three motifs', 'done'),
      todo('t4', 'Score motif A', 'done'),
      todo('t5', 'Score motif B', 'timely'),
      todo('t6', 'Score motif C', 'timely'),
      todo('t7', 'Render stems', 'timely'),
      todo('t8', 'Master', 'overdue'),
    ],
  },
  {
    id: 'proj-landing',
    title: 'Launch landing page',
    due: now() + 52 * HOUR,
    target_finish: now() + 42 * HOUR,
    buffer_hours: 10,
    seed_ids: [],
    todos: [
      todo('l1', 'Pick the headline', 'done'),
      todo('l2', 'Write the hero', 'done'),
      todo('l3', 'Build the sections', 'timely'),
      todo('l4', 'Wire the CTA', 'timely'),
      todo('l5', 'Ship it', 'timely'),
    ],
  },
];
