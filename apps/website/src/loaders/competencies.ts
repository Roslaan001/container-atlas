import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import { parse } from 'yaml';

/**
 * Loads every `*.yaml` file in `content/competencies/`. Each file holds a list of
 * competencies, and each competency becomes its own collection entry, so lessons
 * and incidents can point at a single competency with `reference('competencies')`.
 */
export function competencyLoader(dir: URL): Loader {
	return {
		name: 'atlas-competency-loader',
		load: async ({ store, parseData, logger, watcher }) => {
			const root = fileURLToPath(dir);
			const sync = async () => {
				store.clear();
				const files = (await readdir(root)).filter((f) => f.endsWith('.yaml')).sort();
				for (const file of files) {
					const path = join(root, file);
					const items = parse(await readFile(path, 'utf8'));
					if (!Array.isArray(items)) {
						throw new Error(`${file}: expected a YAML list of competencies`);
					}
					for (const item of items) {
						if (store.has(item.id)) {
							throw new Error(`${file}: duplicate competency id "${item.id}"`);
						}
						const data = await parseData({ id: item.id, data: item });
						store.set({ id: item.id, data, filePath: relative(process.cwd(), path) });
					}
				}
				logger.info(`Loaded ${store.keys().length} competencies`);
			};
			await sync();
			watcher?.add(root);
			watcher?.on('change', (p) => p.startsWith(root) && sync());
		},
	};
}
