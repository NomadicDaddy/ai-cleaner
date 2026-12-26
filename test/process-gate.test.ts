import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { loadBundledConfig } from '../src/config.ts';
import { buildTargetPlan } from '../src/filesystem-safety.ts';
import { isBlockedByRunningProcess } from '../src/process-gate.ts';
import {
	cleanupTemporaryRoots,
	createTemporaryRoot,
	runCli,
	targetFor,
	writeConfig,
} from './cli-fixture.ts';

afterEach(cleanupTemporaryRoots);

/** The program that runs these tests and the CLI under test: always in the process list. */
const RUNNING = path.basename(process.execPath);

const createGatedLog = (closedProcesses: string[]): { configPath: string; log: string } => {
	const root = createTemporaryRoot();
	const logs = path.join(root, 'logs');
	fs.mkdirSync(logs);
	const log = path.join(logs, 'run.log');
	fs.writeFileSync(log, 'log');
	return { configPath: writeConfig(root, [targetFor(logs, { closedProcesses })]), log };
};

describe('targets that need their programs closed', () => {
	test('an applied run refuses the target while a program runs', async () => {
		const { configPath, log } = createGatedLog(['not-a-program', RUNNING]);
		const result = await runCli(['--config', configPath, '--apply']);
		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain(
			`Refusing test / Test artifacts, close it first: ${RUNNING}`,
		);
		expect(result.stdout).toContain('Failed or refused: 1.');
		expect(fs.existsSync(log)).toBeTrue();
	});

	test('an applied run cleans the target while its programs are closed', async () => {
		const { configPath, log } = createGatedLog(['not-a-program']);
		const result = await runCli(['--config', configPath, '--apply']);
		expect(result.exitCode).toBe(0);
		expect(fs.existsSync(log)).toBeFalse();
	});

	test('a preview reports a running program and still lists the artifacts', async () => {
		const { configPath, log } = createGatedLog([RUNNING]);
		const result = await runCli(['--config', configPath]);
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain(`--apply would refuse it, close it first: ${RUNNING}`);
		expect(result.stdout).toContain('Would delete');
		expect(fs.existsSync(log)).toBeTrue();
	});

	test('a preview reports that the programs are closed', async () => {
		const { configPath } = createGatedLog(['not-a-program']);
		const result = await runCli(['--config', configPath]);
		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain('its programs are closed, so --apply can clean it.');
	});

	test('a failed or empty listing blocks an applied run', () => {
		const root = createTemporaryRoot();
		const [planned] = buildTargetPlan([targetFor(root, { closedProcesses: ['app'] })]);
		if (planned === undefined) throw new Error('no plan');
		const failing = (): string[] => {
			throw new Error('listing failed');
		};
		expect(isBlockedByRunningProcess(planned, true, failing)).toBeTrue();
		expect(isBlockedByRunningProcess(planned, true, () => [])).toBeTrue();
		expect(isBlockedByRunningProcess(planned, false, failing)).toBeFalse();
	});

	test('names match without their folder, .exe ending or case', () => {
		const root = createTemporaryRoot();
		const [planned] = buildTargetPlan([targetFor(root, { closedProcesses: ['Buzz-Desktop'] })]);
		if (planned === undefined) throw new Error('no plan');
		for (const name of ['buzz-desktop.exe', 'BUZZ-DESKTOP.EXE', '/opt/buzz/buzz-desktop']) {
			expect(isBlockedByRunningProcess(planned, true, () => [name])).toBeTrue();
		}
		expect(isBlockedByRunningProcess(planned, true, () => ['buzz-desktop-2'])).toBeFalse();
	});

	test('a long name matches the shortened one Linux lists', () => {
		const root = createTemporaryRoot();
		const [planned] = buildTargetPlan([
			targetFor(root, { closedProcesses: ['long-program-name'] }),
		]);
		if (planned === undefined) throw new Error('no plan');
		expect(isBlockedByRunningProcess(planned, true, () => ['long-program-na'])).toBeTrue();
		expect(isBlockedByRunningProcess(planned, true, () => ['long-program'])).toBeFalse();
	});

	test('a target without any of its folders needs no check', () => {
		const missing = path.join(createTemporaryRoot(), 'missing');
		const [planned] = buildTargetPlan([targetFor(missing, { closedProcesses: ['app'] })]);
		if (planned === undefined) throw new Error('no plan');
		expect(isBlockedByRunningProcess(planned, true, () => ['app'])).toBeFalse();
	});

	test('rejects closedProcesses without a name', async () => {
		const { configPath } = createGatedLog([]);
		const result = await runCli(['--config', configPath]);
		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain('closedProcesses must be a non-empty array.');
	});
});

describe('the Buzz preset', () => {
	test('names exactly the disposable folders, all aggressive and gated', () => {
		const targets = loadBundledConfig().presets?.buzz ?? [];
		const data = '~/AppData/Roaming/xyz.block.buzz.app';
		const web = '~/AppData/Local/xyz.block.buzz.app/EBWebView';
		expect(targets.flatMap((target) => target.paths)).toEqual([
			`${data}/agents/logs`,
			'~/AppData/Roaming/Buzz/node-tools/cache',
			`${web}/Default/Cache`,
			`${web}/Default/Code Cache`,
			`${web}/Default/DawnGraphiteCache`,
			`${web}/Default/DawnWebGPUCache`,
			`${web}/Default/GPUCache`,
			`${web}/GrShaderCache`,
			`${web}/ShaderCache`,
			`${web}/Crashpad/reports`,
		]);
		for (const target of targets) {
			expect(target.risk).toBe('aggressive');
			expect(target.closedProcesses).toEqual([
				'Buzz',
				'buzz-desktop',
				'buzz-acp',
				'buzz-agent',
			]);
		}
	});
});
