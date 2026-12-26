import * as childProcess from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import type { PlannedTarget } from './filesystem-safety.ts';

import { formatErrorMessage, formatLogValue } from './reporting.ts';

type ProcessLister = () => string[];

/** Names of every running process, as the operating system's own tool lists them. */
const listProcessNames: ProcessLister = () => {
	const isWindows = process.platform === 'win32';
	const [command, args] = isWindows
		? [
				path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tasklist.exe'),
				['/FO', 'CSV', '/NH'],
			]
		: ['ps', ['-A', '-o', 'comm=']];
	const result = childProcess.spawnSync(command, args, {
		encoding: 'utf8',
		maxBuffer: 16 * 1024 * 1024,
		timeout: 15_000,
		windowsHide: true,
	});
	if (result.error !== undefined) throw result.error;
	if (result.status !== 0) {
		throw new Error(`${path.basename(command)} ended with exit code ${result.status}.`);
	}
	return result.stdout
		.split(/\r?\n/)
		.map((line) => (isWindows ? (/^"([^"]+)"/.exec(line)?.[1] ?? '') : line.trim()))
		.filter((name) => name.length > 0);
};

const comparableName = (name: string): string =>
	path
		.basename(name)
		.toLowerCase()
		.replace(/\.exe$/, '');

/** Linux shows only this many characters of a program's name. */
const LINUX_NAME_LIMIT = 15;

/** Why the target must not be cleaned now, or undefined while its programs are closed. */
const findObstacle = (
	closedProcesses: string[],
	listProcesses: ProcessLister,
): string | undefined => {
	try {
		const running = new Set(listProcesses().map(comparableName));
		// This process itself always runs, so an empty list means the listing failed.
		if (running.size === 0) throw new Error('the list is empty');
		const open = closedProcesses.filter((name) => {
			const wanted = comparableName(name);
			return running.has(wanted) || running.has(wanted.slice(0, LINUX_NAME_LIMIT));
		});
		return open.length === 0 ? undefined : `close it first: ${formatLogValue(open.join(', '))}`;
	} catch (err) {
		return `the running programs can't be listed: ${formatErrorMessage(err)}`;
	}
};

/**
 * Whether a target that may be cleaned only while its programs are closed must be left alone.
 * A failed check counts as "running". A preview only reports the state. Without any of the
 * target's folders there is nothing to protect, so the check is skipped.
 */
export const isBlockedByRunningProcess = (
	{ roots, target }: PlannedTarget,
	apply: boolean,
	listProcesses: ProcessLister = listProcessNames,
): boolean => {
	const { closedProcesses } = target;
	if (closedProcesses === undefined) return false;
	if (!roots.some((root) => fs.existsSync(root.resolvedPath))) return false;

	const label = `${formatLogValue(target.tool)} / ${formatLogValue(target.name)}`;
	const obstacle = findObstacle(closedProcesses, listProcesses);
	if (!apply) {
		console.log(
			obstacle === undefined
				? `\n${label}: its programs are closed, so --apply can clean it.`
				: `\n${label}: --apply would refuse it, ${obstacle}`,
		);
		return false;
	}
	if (obstacle === undefined) return false;
	console.error(`\nRefusing ${label}, ${obstacle}`);
	return true;
};
