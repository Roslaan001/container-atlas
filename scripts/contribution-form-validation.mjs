const REQUIRED_FIELDS = {
	'incident-submission.yml': ['title', 'environment', 'symptoms', 'evidence', 'root_cause', 'remediation', 'reproduction', 'sources'],
};

/** Check the required questions that make incident proposals reviewable and safe. */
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
