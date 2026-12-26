import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import type { TestTarget } from './cli-fixture.ts';

import { cleanupTemporaryRoots, createTemporaryRoot, runCli, targetFor } from './cli-fixture.ts';

afterEach(cleanupTemporaryRoots);

interface Folders {
	keep: string;
	keptFile: string;
	logs: string;
	otherFile: string;
	root: string;
}

/** `logs/keepme` belongs to the switched-off target, `logs/other` to nobody. */
const createFolders = (keepSegments: string[] = ['keepme']): Folders => {
	const root = createTemporaryRoot();
	const logs = path.join(root, 'logs');
	const keep = path.join(logs, ...keepSegments);
	const other = path.join(logs, 'other');
	fs.mkdirSync(path.join(keep, 'session'), { recursive: true });
	fs.mkdirSync(path.join(other, 'session'), { recursive: true });
	const keptFile = path.join(keep, 'session', 'kept.log');
	const otherFile = path.join(other, 'session', 'old.log');
	fs.writeFileSync(keptFile, 'kept');
	fs.writeFileSync(otherFile, 'old');
	return { keep, keptFile, logs, otherFile, root };
};

const applyConfig = async (
	root: string,
	config: Record<string, unknown>,
	args: string[] = [],
): ReturnType<typeof runCli> => {
	const configPath = path.join(root, 'config.json');
	fs.writeFileSync(
		configPath,
		JSON.stringify({ defaultRetention: { allowEmpty: true, keepCount: 0 }, ...config }),
	);
	return runCli(['--config', configPath, '--apply', ...args]);
};

const SWITCHED_OFF: [string, Partial<TestTarget>][] = [
	['disabled', { enabled: false }],
	['aggressive in a normal run', { risk: 'aggressive' }],
];

describe('switched-off targets keep their folders', () => {
	for (const [state, off] of SWITCHED_OFF) {
		test(`targetPaths leaves the folder of a target alone that is ${state}`, async () => {
			const { keep, keptFile, logs, otherFile, root } = createFolders();
			const result = await applyConfig(root, {
				targetPaths: [logs],
				targets: [targetFor(keep, off)],
			});
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain('already covered by explicit target');
			expect(fs.existsSync(keptFile)).toBeTrue();
			expect(fs.existsSync(otherFile)).toBeFalse();
		});

		test(`a target above skips the folder of a target that is ${state}`, async () => {
			const { keep, keptFile, logs, otherFile, root } = createFolders();
			const result = await applyConfig(root, {
				targets: [targetFor(logs), targetFor(keep, off)],
			});
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain('Skipping entry of a switched-off target');
			expect(result.stdout).toContain('Skipped: 2');
			expect(fs.existsSync(keptFile)).toBeTrue();
			expect(fs.existsSync(otherFile)).toBeFalse();
		});
	}

	test('a folder deeper inside an entry protects the whole entry', async () => {
		const { keep, keptFile, logs, otherFile, root } = createFolders(['app', 'keepme']);
		const result = await applyConfig(root, {
			targets: [targetFor(logs), targetFor(keep, { enabled: false })],
		});
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(keptFile)).toBeTrue();
		expect(fs.existsSync(otherFile)).toBeFalse();
	});

	test('targetPaths skips a switched-off folder one level further down', async () => {
		const { keep, keptFile, logs, root } = createFolders(['app', 'keepme']);
		const result = await applyConfig(root, {
			targetPaths: [logs],
			targets: [targetFor(keep, { enabled: false })],
		});
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(keptFile)).toBeTrue();
	});

	test('a target on the same folder or below it deletes nothing there', async () => {
		const { keep, keptFile, root } = createFolders();
		for (const activePath of [keep, path.join(keep, 'session')]) {
			const result = await applyConfig(root, {
				targets: [targetFor(activePath), targetFor(keep, { enabled: false })],
			});
			expect(result.exitCode).toBe(0);
			expect(fs.existsSync(keptFile)).toBeTrue();
		}
	});

	test('targetPaths on the switched-off folder itself deletes nothing there', async () => {
		const { keptFile, logs, otherFile, root } = createFolders();
		const result = await applyConfig(root, {
			targetPaths: [logs],
			targets: [targetFor(logs, { enabled: false })],
		});
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(keptFile)).toBeTrue();
		expect(fs.existsSync(otherFile)).toBeTrue();
	});

	test('--agent respects a switched-off target outside the selected preset', async () => {
		const { keep, keptFile, logs, otherFile, root } = createFolders();
		const result = await applyConfig(
			root,
			{
				presets: { app: [targetFor(logs)] },
				targets: [targetFor(keep, { enabled: false })],
			},
			['--agent', 'app'],
		);
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(keptFile)).toBeTrue();
		expect(fs.existsSync(otherFile)).toBeFalse();
	});

	test('a switched-off target that reaches its folder through a link protects it', async () => {
		const { keep, keptFile, logs, root } = createFolders();
		const link = path.join(root, 'link');
		fs.symlinkSync(keep, link, 'junction');
		const result = await applyConfig(root, {
			targets: [targetFor(logs), targetFor(link, { enabled: false })],
		});
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(keptFile)).toBeTrue();
	});
});

describe('arguments named like built-in properties', () => {
	test('constructor and toString are unknown arguments', async () => {
		for (const argument of ['constructor', 'toString']) {
			const result = await runCli([argument]);
			expect(result.exitCode).toBe(2);
			expect(result.stderr).toContain(`Unknown argument: ${argument}`);
		}
	});
});
