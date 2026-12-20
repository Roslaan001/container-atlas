const REQUIRED_FIELDS = {
	'incident-submission.yml': ['title', 'environment', 'symptoms', 'evidence', 'root_cause', 'remediation', 'reproduction', 'sources'],
	'lab-submission.yml': [
		'title', 'lab_type', 'learning_objectives', 'competencies', 'prerequisites', 'environment', 'cost',
		'permissions_resources', 'setup', 'challenge', 'validation', 'cleanup', 'troubleshooting', 'evidence', 'sources', 'safety_and_license',
	],
	'contribution-proposal.yml': [
		'contribution_type', 'affected_area', 'problem', 'proposal', 'acceptance_criteria', 'evidence',
		'security_cost', 'validation_plan', 'contribution_terms',
	],
};

/** Check the required questions that make incident and lab proposals reviewable and safe. */
export function validateContributionForm(fileName, form) {
	const requiredIds = REQUIRED_FIELDS[fileName];
	if (!requiredIds) return [];
	const fields = new Map((Array.isArray(form?.body) ? form.body : []).filter((field) => typeof field?.id === 'string').map((field) => [field.id, field]));
	const errors = [];
	for (const id of requiredIds) {
		const field = fields.get(id);
		if (!field) {
			errors.push(`missing required question "${id}"`);
			continue;
		}
		if (field.type === 'checkboxes') {
			const options = field.attributes?.options;
			if (!Array.isArray(options) || options.length === 0 || options.some((option) => option?.required !== true)) {
				errors.push(`question "${id}" must require every confirmation checkbox`);
			}
		} else if (field.validations?.required !== true) {
			errors.push(`question "${id}" must be required`);
		}
	}
	return errors;
}
