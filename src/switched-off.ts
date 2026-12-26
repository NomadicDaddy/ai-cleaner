import type { CleanupTarget } from './config.ts';
import type { FilesystemAdapter } from './filesystem-adapter.ts';

import { isDangerousRootPath } from './dangerous-roots.ts';
import { expandPath, isWithinOrEqual, normalizeForCompare } from './filesystem-safety.ts';

const resolvedForms = (configuredPath: string, fsAdapter: FilesystemAdapter): string[] => {
	let expanded: string;
	try {
		expanded = expandPath(configuredPath);
	} catch {
		// A path that can't be resolved, for example because a variable is missing, names no
		// folder to protect, and a switched-off target must not stop the run.
		return [];
	}
	try {
		return [expanded, fsAdapter.realpathSync(expanded)];
	} catch {
		return [expanded];
	}
};

/** The folders of switched-off targets, as configured and with links resolved. */
export const switchedOffPaths = (
	targets: CleanupTarget[],
	fsAdapter: FilesystemAdapter,
): string[] => {
	const forms = targets.flatMap((target) =>
		target.paths.flatMap((configuredPath) => resolvedForms(configuredPath, fsAdapter)),
	);
	return [...new Set(forms.map(normalizeForCompare))];
};

/**
 * Whether deleting the artifact would delete from a switched-off target's folder. A dangerous
 * root, such as the home directory, does not protect what is below it: no target may clean
 * there, so switching one off says nothing about the folders inside.
 */
export const isInSwitchedOffPath = (artifactPath: string, protectedPaths: string[]): boolean => {
	const artifact = normalizeForCompare(artifactPath);
	return protectedPaths.some(
		(protectedPath) =>
			isWithinOrEqual(protectedPath, artifact) ||
			(isWithinOrEqual(artifact, protectedPath) && !isDangerousRootPath(protectedPath)),
	);
};
