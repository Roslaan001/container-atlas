export const navigation = [
	{ label: 'Start Learning', href: '/paths/', sections: ['paths', 'foundations', 'docker', 'kubernetes'] },
	{ label: 'Explore', href: '/paths/#service-roadmaps', sections: ['ecs', 'eks', 'fargate', 'ecr', 'batch', 'lambda', 'elastic-beanstalk', 'rosa', 'architecture', 'news'] },
	{ label: 'Practice', href: '/labs/', sections: ['labs', 'forge', 'sandbox'] },
	{ label: 'Investigate', href: '/incidents/', sections: ['incidents'] },
	{ label: 'Reference', href: '/practices/', sections: ['practices', 'networking', 'security', 'observability', 'cost', 'pricing', 'coverage', 'about'] },
	{ label: 'My Progress', href: '/roadmap/', sections: ['roadmap', 'competencies', 'assessments', 'portfolio'] },
	{ label: 'Contribute', href: '/contribute/', sections: ['contribute'] },
] as const;

export function navigationSection(path: string) {
	if (path === '/about/contributors/') return navigation.find(({ label }) => label === 'Contribute');
	const section = path.split('/')[1];
	return navigation.find(({ sections }) => sections.some((value) => value === section));
}
