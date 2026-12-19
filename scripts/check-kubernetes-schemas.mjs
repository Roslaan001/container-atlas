#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const inventoryPath = 'content/kubernetes-custom-resource-schemas.json';
const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
const errors = [];
const coreGroups = new Set(inventory?.core_api_groups ?? []);
const registered = new Map();

function key(apiVersion, kind) {
	return `${apiVersion}/${kind}`;
}

for (const resource of inventory?.resources ?? []) {
	if (!resource?.api_version || !resource?.kind) {
		errors.push(`${inventoryPath}: each resource needs api_version and kind.`);
		continue;
	}
	const resourceKey = key(resource.api_version, resource.kind);
	if (registered.has(resourceKey)) errors.push(`${inventoryPath}: duplicate resource ${resourceKey}.`);
	registered.set(resourceKey, resource);
	if (!['schema', 'review-only'].includes(resource.validation)) {
		errors.push(`${inventoryPath}: ${resourceKey} validation must be schema or review-only.`);
	}
	if (resource.validation === 'review-only' && !resource.exclusion_reason) {
		errors.push(`${inventoryPath}: ${resourceKey} needs an exclusion_reason for review-only status.`);
	}
	if (resource.validation === 'schema') {
		if (!resource.schema || !resource.source) errors.push(`${inventoryPath}: ${resourceKey} needs schema and source paths.`);
		else {
			try {
				JSON.parse(await readFile(resource.schema, 'utf8'));
			} catch {
				errors.push(`${inventoryPath}: schema file is missing or invalid JSON for ${resourceKey}: ${resource.schema}.`);
			}
		}
	}
}

const manifestFiles = [];
async function walk(directory) {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) await walk(path);
		else if (/\.ya?ml$/i.test(entry.name)) manifestFiles.push(path);
	}
}
for (const root of ['labs', 'evidence']) await walk(root);

const found = new Map();
// Extract only top-level GVK scalars; Kubeconform remains responsible for YAML syntax and schema validation.
function topLevelScalar(line, field) {
	const match = line.match(new RegExp(`^${field}:\\s*(.*?)\\s*(?:#.*)?$`));
	if (!match) return undefined;
	const value = match[1].trim();
	const quoted = value.match(/^(['"])(.*)\1$/);
	return (quoted ? quoted[2] : value) || undefined;
}

for (const file of manifestFiles.sort()) {
	const documentText = await readFile(file, 'utf8');
	let resource = {};
	const collect = () => {
		if (typeof resource.apiVersion !== 'string' || typeof resource.kind !== 'string') return;
		const [group] = resource.apiVersion.split('/');
		if (!resource.apiVersion.includes('/') || coreGroups.has(group)) return;
		const resourceKey = key(resource.apiVersion, resource.kind);
		if (!found.has(resourceKey)) found.set(resourceKey, new Set());
		found.get(resourceKey).add(file);
		if (!registered.has(resourceKey)) errors.push(`${file}: unregistered non-core API resource ${resourceKey}; add a schema or a reviewed exclusion to ${inventoryPath}.`);
	};
	for (const line of documentText.split(/\r?\n/)) {
		if (/^---\s*(?:#.*)?$/.test(line) || /^\.\.\.\s*(?:#.*)?$/.test(line)) {
			collect();
			resource = {};
			continue;
		}
		const apiVersion = topLevelScalar(line, 'apiVersion');
		const kind = topLevelScalar(line, 'kind');
		if (apiVersion !== undefined) resource.apiVersion = apiVersion;
		if (kind !== undefined) resource.kind = kind;
	}
	collect();
}

for (const resourceKey of registered.keys()) {
	if (!found.has(resourceKey)) errors.push(`${inventoryPath}: stale entry; ${resourceKey} is not used by any labs/ or evidence/ YAML manifest.`);
}
for (const error of errors) console.error(`error: ${error}`);
console.log(`${manifestFiles.length} Kubernetes manifest file(s) inventoried; ${found.size} custom resource type(s), ${errors.length} error(s)`);
process.exit(errors.length ? 1 : 0);
