#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, validateSchemaSource } from './schema-freshness-core.mjs';

const inventoryPath = 'content/kubernetes-custom-resource-schemas.json';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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
		if (typeof resource.schema !== 'string' || !resource.schema.startsWith('schemas/kubernetes/')) {
			errors.push(`${inventoryPath}: ${resourceKey} schema must be under schemas/kubernetes/.`);
		}
		for (const error of validateSchemaSource(resource.source)) errors.push(`${inventoryPath}: ${resourceKey}: ${error}.`);
		const schemaPath = typeof resource.schema === 'string' ? resolve(ROOT, resource.schema) : '';
		const schemaRelativePath = schemaPath ? relative(ROOT, schemaPath) : '';
		if (schemaPath && (schemaRelativePath.startsWith('..') || isAbsolute(schemaRelativePath))) {
			errors.push(`${inventoryPath}: ${resourceKey} schema path must remain inside the repository.`);
		} else if (typeof resource.schema === 'string') {
			try {
				const schemaBytes = await readFile(schemaPath);
				JSON.parse(schemaBytes.toString('utf8'));
				if (resource.source?.sha256 && sha256(schemaBytes) !== resource.source.sha256) {
					errors.push(`${inventoryPath}: ${resourceKey} checksum mismatch for ${resource.schema}; update the schema and its recorded source checksum together.`);
				}
			} catch (error) {
				errors.push(`${inventoryPath}: schema file is missing or invalid JSON for ${resourceKey}: ${resource.schema} (${error.message}).`);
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
