import * as path from "path";
import * as vscode from "vscode";
import { PreparedShader, ShaderDiagnostic } from "../types";

const IMPORT_PATTERN = /^\s*#import\s+(.+?)\s*$/gm;

export async function prepareBevyShader(
  shaderUri: vscode.Uri,
  entryPointCandidates: string[]
): Promise<PreparedShader> {
  const diagnostics: ShaderDiagnostic[] = [];
  const dependencies: string[] = [];
  const visited = new Set<string>();
  const source = await expandShader(shaderUri, visited, diagnostics, dependencies);
  const fragment = detectFragmentEntryPoint(source, entryPointCandidates);
  const entryPoint = fragment?.name ?? null;

  if (!entryPoint) {
    diagnostics.push({
      severity: "warning",
      message: "No compatible fragment entry point found. Tried: " + entryPointCandidates.join(", ")
    });
  }
  if (fragment && fragment.parameters.trim().length > 0) {
    diagnostics.push({
      severity: "warning",
      message: `Fragment entry point "${fragment.name}" has parameters. The current preview wrapper only supports zero-argument fragment functions.`
    });
  }

  return {
    source,
    entryPoint,
    diagnostics,
    dependencies,
    renderable: Boolean(entryPoint) && fragment?.parameters.trim().length === 0
  };
}

async function expandShader(
  shaderUri: vscode.Uri,
  visited: Set<string>,
  diagnostics: ShaderDiagnostic[],
  dependencies: string[]
): Promise<string> {
  if (visited.has(shaderUri.fsPath)) {
    diagnostics.push({
      severity: "warning",
      message: `Skipped recursive import: ${shaderUri.fsPath}`,
      file: shaderUri.fsPath
    });
    return "";
  }

  visited.add(shaderUri.fsPath);
  dependencies.push(shaderUri.fsPath);

  let rawSource: string;
  try {
    rawSource = Buffer.from(await vscode.workspace.fs.readFile(shaderUri)).toString("utf8");
  } catch (error) {
    diagnostics.push({
      severity: "error",
      message: `Unable to read shader: ${formatError(error)}`,
      file: shaderUri.fsPath
    });
    return "";
  }

  const imports = [...rawSource.matchAll(IMPORT_PATTERN)];
  if (imports.length === 0) {
    return annotateSource(shaderUri, rawSource);
  }

  let expanded = rawSource;
  for (const match of imports) {
    const wholeMatch = match[0];
    const importValue = (match[1] ?? "").trim();
    const replacement = await resolveImport(shaderUri, importValue, visited, diagnostics, dependencies);
    expanded = expanded.replace(wholeMatch, replacement);
  }

  return annotateSource(shaderUri, expanded);
}

async function resolveImport(
  fromUri: vscode.Uri,
  importValue: string,
  visited: Set<string>,
  diagnostics: ShaderDiagnostic[],
  dependencies: string[]
): Promise<string> {
  const cleaned = importValue.replace(/;$/, "").trim();
  const quoted = cleaned.match(/^["'](.+?)["']$/);

  if (quoted) {
    const targetPath = quoted[1];
    const baseDir = path.dirname(fromUri.fsPath);
    const resolvedPath = path.resolve(baseDir, targetPath);
    const targetUri = vscode.Uri.file(resolvedPath);
    try {
      await vscode.workspace.fs.stat(targetUri);
    } catch {
      diagnostics.push({
        severity: "error",
        message: `Missing local import: ${targetPath}`,
        file: fromUri.fsPath
      });
      return `// Unresolved local import: ${targetPath}`;
    }

    const imported = await expandShader(targetUri, visited, diagnostics, dependencies);
    return `\n// begin import ${targetPath}\n${imported}\n// end import ${targetPath}\n`;
  }

  const bevyImportUri = await resolveBevyStyleImport(cleaned);
  if (bevyImportUri) {
    const imported = await expandShader(bevyImportUri, visited, diagnostics, dependencies);
    return `\n// begin bevy import ${cleaned}\n${imported}\n// end bevy import ${cleaned}\n`;
  }

  diagnostics.push({
    severity: "warning",
    message: `Bevy import not yet resolved automatically: ${cleaned}`,
    file: fromUri.fsPath
  });
  return `// Unresolved Bevy import: ${cleaned}`;
}

function annotateSource(shaderUri: vscode.Uri, source: string): string {
  return `\n// file: ${shaderUri.fsPath}\n${source}\n`;
}

function detectFragmentEntryPoint(
  source: string,
  entryPointCandidates: string[]
): { name: string; parameters: string } | null {
  const functions = [...source.matchAll(/@fragment[\s\S]*?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*?)\)/g)].map(
    (match) => ({
      name: match[1],
      parameters: match[2] ?? ""
    })
  );

  for (const candidate of entryPointCandidates) {
    const found = functions.find((fn) => fn.name === candidate);
    if (found) {
      return found;
    }
  }

  return functions[0] ?? null;
}

async function resolveBevyStyleImport(importValue: string): Promise<vscode.Uri | null> {
  const workspaceFolders = vscode.workspace.workspaceFolders ?? [];
  if (workspaceFolders.length === 0) {
    return null;
  }

  const normalized = importValue.replace(/^<|>$/g, "");
  const segments = normalized.split("::").filter(Boolean);
  if (segments.length === 0) {
    return null;
  }

  const last = segments[segments.length - 1];
  const globCandidates = [
    `**/${segments.join("/")}.wgsl`,
    `**/${segments[0]}/**/${last}.wgsl`,
    `**/${last}.wgsl`
  ];

  for (const folder of workspaceFolders) {
    for (const pattern of globCandidates) {
      const found = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, pattern), undefined, 1);
      if (found.length > 0) {
        return found[0];
      }
    }
  }

  return null;
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}
