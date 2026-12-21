const GITHUB_NOREPLY = /^(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/i;

/** Return reviewer logins that also appear as Git authors for the page. */
export function reviewersWhoAuthoredPage(reviewedBy, authors, contributors) {
	const gitNames = new Map();
	for (const contributor of contributors) {
		for (const name of contributor.git_names ?? []) {
			const key = String(name).toLocaleLowerCase();
			gitNames.set(key, [...(gitNames.get(key) ?? []), String(contributor.id).toLowerCase()]);
		}
	}

	const authorLogins = new Set();
	for (const author of authors) {
		const login = String(author.email ?? '').match(GITHUB_NOREPLY)?.[1];
		if (login) authorLogins.add(login.toLowerCase());
		for (const matchedLogin of gitNames.get(String(author.name ?? '').toLocaleLowerCase()) ?? []) {
			authorLogins.add(matchedLogin);
		}
	}

	return [...new Set(reviewedBy.map((login) => String(login).toLowerCase()))]
		.filter((login) => authorLogins.has(login));
}
