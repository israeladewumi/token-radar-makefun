// Launch Radar — command-line entrypoint (fresh rebuild).
//
// One sealed snapshot goes in; one publishable radar comes out. The run
// scores every eligible pre-token protocol with the radar-3.3 model and
// writes four things into the output directory: the ranked board as
// JSON, the browser dataset as a script, the static dashboard page with
// its screenshots, and the kit dossier that wraps the page for judging.
//
// Invocation:
//   MAKEFUN_OUTPUT_DIR=<dir> node main.ts --input <snapshot.json>
//
// The program touches no network and embeds no clock reading in any
// output byte, so repeated runs on one snapshot agree exactly.

import * as nodeFs from 'node:fs';
import * as nodePath from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  boardIssue as gateCheckBoard,
  buildRadar as scoreSnapshotIntoRadar,
  dataScript as renderBrowserDataset,
  parseSnapshot as decodeSnapshotDocument,
} from './lib/model.ts';
import { buildDossier as assembleKitDossier } from './vendor/makefun-board.ts';

/** Text budget handed to the kit dossier builder, in UTF-8 bytes. */
const DOSSIER_TEXT_BUDGET_BYTES = 65_536;

/** Folder names the published radar is assembled from, beside this file. */
const PAGE_SOURCE_FOLDER = 'dashboard';
const SHOT_SOURCE_FOLDER = 'screenshots';

/**
 * Pull the snapshot path out of the argument list. Both spellings work:
 * a bare `--input` followed by its value, and `--input=<path>`.
 */
function locateSnapshotArgument(argv: readonly string[]): string {
  for (let cursor = 0; cursor < argv.length; cursor += 1) {
    const token = argv[cursor]!;
    if (token === '--input') {
      const following = argv[cursor + 1];
      if (following === undefined || following.startsWith('--')) {
        throw new Error('radar run: --input needs a snapshot path after it');
      }
      return following;
    }
    if (token.startsWith('--input=')) {
      const inlineValue = token.slice('--input='.length);
      if (inlineValue.length === 0) {
        throw new Error('radar run: --input= needs a snapshot path after the equals sign');
      }
      return inlineValue;
    }
  }
  throw new Error('radar run: no --input <snapshot.json> argument was given');
}

/** Decide where the radar is published: the env override, else ./out. */
function locateOutputRoot(env: Record<string, string | undefined>): string {
  const configured = env.MAKEFUN_OUTPUT_DIR;
  const chosen = configured === undefined || configured.trim().length === 0 ? 'out' : configured.trim();
  return nodePath.resolve(chosen);
}

/** Directory holding this entrypoint, so asset lookup ignores the cwd. */
function entrypointFolder(): string {
  return fileURLToPath(new URL('.', import.meta.url));
}

/** Create a directory (and any missing parents) when it is not there. */
function ensureFolder(folderPath: string): void {
  nodeFs.mkdirSync(folderPath, { recursive: true });
}

/**
 * Copy every regular file of one shipped asset folder into the output
 * tree, in name order, byte for byte. Returns how many files moved.
 */
function stageAssetFolder(sourceFolder: string, targetFolder: string): number {
  ensureFolder(targetFolder);
  const entries = nodeFs.readdirSync(sourceFolder, { withFileTypes: true });
  const fileNames = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  if (fileNames.length === 0) {
    throw new Error(`radar run: asset folder ${sourceFolder} holds no file to publish`);
  }
  for (const fileName of fileNames) {
    nodeFs.copyFileSync(nodePath.join(sourceFolder, fileName), nodePath.join(targetFolder, fileName));
  }
  return fileNames.length;
}

/**
 * Read the snapshot document as text, refusing anything that is not a
 * plain, non-empty file before the model ever sees it. A missing path,
 * a directory or a zero-byte file each fails with its own plain reason.
 */
function readSnapshotText(snapshotPath: string): string {
  let snapshotStat: ReturnType<typeof nodeFs.statSync>;
  try {
    snapshotStat = nodeFs.statSync(snapshotPath);
  } catch {
    throw new Error(`radar run: snapshot path ${snapshotPath} cannot be found`);
  }
  if (!snapshotStat.isFile()) {
    throw new Error(`radar run: snapshot path ${snapshotPath} is not a regular file`);
  }
  if (snapshotStat.size === 0) {
    throw new Error(`radar run: snapshot path ${snapshotPath} is empty`);
  }
  return nodeFs.readFileSync(snapshotPath, 'utf8');
}

/** Serialise the ranked board exactly as board.json is published. */
function renderBoardDocument(boardRows: readonly unknown[]): string {
  return `${JSON.stringify({ rows: boardRows })}\n`;
}

/** Write one published text file into the output root as UTF-8. */
function writePublishedTextFile(outputRoot: string, fileName: string, contents: string): void {
  nodeFs.writeFileSync(nodePath.join(outputRoot, fileName), contents, 'utf8');
}

/**
 * Run the whole pipeline once: decode the snapshot, score it, hold the
 * board against the gate mirror, then publish board, dataset, page,
 * screenshots and dossier in that order.
 */
function executeRadarRun(argv: readonly string[], env: Record<string, string | undefined>): void {
  const snapshotPath = locateSnapshotArgument(argv);
  const outputRoot = locateOutputRoot(env);
  const homeFolder = entrypointFolder();

  const snapshotText = readSnapshotText(snapshotPath);
  const snapshot = decodeSnapshotDocument(snapshotText);
  const scored = scoreSnapshotIntoRadar(snapshot);

  const gateComplaint = gateCheckBoard(scored.board, snapshot);
  if (gateComplaint !== null) {
    throw new Error(`radar run: the scored board fails its gate mirror: ${gateComplaint}`);
  }

  ensureFolder(outputRoot);
  writePublishedTextFile(outputRoot, 'board.json', renderBoardDocument(scored.board));
  writePublishedTextFile(outputRoot, 'data.js', renderBrowserDataset(scored.radar));

  const pageFileCount = stageAssetFolder(
    nodePath.join(homeFolder, PAGE_SOURCE_FOLDER),
    nodePath.join(outputRoot, PAGE_SOURCE_FOLDER),
  );
  const shotFileCount = stageAssetFolder(
    nodePath.join(homeFolder, SHOT_SOURCE_FOLDER),
    nodePath.join(outputRoot, SHOT_SOURCE_FOLDER),
  );

  const dossierBytes = assembleKitDossier(outputRoot, { text_max_bytes: DOSSIER_TEXT_BUDGET_BYTES });
  nodeFs.writeFileSync(nodePath.join(outputRoot, 'dossier.json'), dossierBytes);

  console.log(`radar run: scored ${scored.board.length} ranked rows from ${snapshotPath}`);
  console.log(`radar run: published board.json, data.js, ${pageFileCount} page files, ${shotFileCount} screenshots`);
  console.log(`radar run: dossier.json holds ${dossierBytes.length} bytes under ${outputRoot}`);
}

try {
  executeRadarRun(process.argv.slice(2), process.env);
} catch (runFailure) {
  const failureText = runFailure instanceof Error ? runFailure.message : String(runFailure);
  console.error(`radar run failed: ${failureText}`);
  process.exitCode = 1;
}
