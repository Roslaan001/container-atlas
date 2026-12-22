import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasUnmappedAuthor, isSoleMaintainerReview, reviewersWhoAuthoredPage } from './content-review-validation.mjs';

test('matches a GitHub noreply author to the reviewer login', () => {
	assert.deepEqual(
		reviewersWhoAuthoredPage(['roslaan001'], [{ name: 'Author', email: '12345+Roslaan001@users.noreply.github.com' }], []),
		['roslaan001'],
	);
});

test('matches a registered Git author name to its contributor login', () => {
	assert.deepEqual(
		reviewersWhoAuthoredPage(['reviewer'], [{ name: 'Known Commit Name', email: 'private@example.test' }], [
			{ id: 'Reviewer', git_names: ['Known Commit Name'] },
		]),
		['reviewer'],
	);
});

test('allows a different registered reviewer and ignores unknown author aliases', () => {
	assert.deepEqual(
		reviewersWhoAuthoredPage(['reviewer'], [{ name: 'Unmapped Author', email: 'author@example.test' }], [
			{ id: 'reviewer', git_names: ['Reviewer Commit Name'] },
		]),
		[],
	);
});

test('does not expose or return Git author email addresses', () => {
	assert.deepEqual(
		reviewersWhoAuthoredPage(['reviewer'], [{ name: 'Reviewer Name', email: 'reviewer@example.test' }], [
			{ id: 'reviewer', git_names: ['Reviewer Name'] },
		]),
		['reviewer'],
	);
});

test('requires private-email Git authors to have a registered name before review can be confirmed', () => {
	assert.equal(hasUnmappedAuthor([{ name: 'Unknown Author', email: 'private@example.test' }], []), true);
	assert.equal(hasUnmappedAuthor([{ name: 'Known Author', email: 'private@example.test' }], [
		{ id: 'contributor', git_names: ['Known Author'] },
	]), false);
	assert.equal(hasUnmappedAuthor([{ name: 'Unknown Author', email: '123+known-user@users.noreply.github.com' }], []), false);
});

test('allows maintainer-reviewed status only for the sole registered maintainer', () => {
	const contributors = [{ id: 'Roslaan001', role: 'Maintainer' }];
	assert.equal(isSoleMaintainerReview(['roslaan001'], contributors), true);
	assert.equal(isSoleMaintainerReview(['another-user'], contributors), false);
	assert.equal(isSoleMaintainerReview(['Roslaan001'], [
		...contributors,
		{ id: 'second-maintainer', role: 'Maintainer' },
	]), false);
});
