import * as vscode from "vscode";
import { prepareBevyShader } from "./bevy/preprocessor";
import { getWebviewHtml } from "./webview/template";

export function activate(context: vscode.ExtensionContext): void {
  const command = vscode.commands.registerCommand("bevyWgslPreview.openPreview", async (resource?: vscode.Uri) => {
    const shaderUri = await resolveShaderUri(resource);
    if (!shaderUri) {
      void vscode.window.showWarningMessage("Open or select a .wgsl file first.");
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "bevyWgslPreview",
      `Bevy WGSL Preview: ${vscode.workspace.asRelativePath(shaderUri, false)}`,
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    panel.webview.html = getWebviewHtml(panel.webview);

    const autoRefresh = vscode.workspace.getConfiguration("bevyWgslPreview").get<boolean>("autoRefresh", true);
    let dependencySet = new Set<string>([shaderUri.fsPath]);
    const refresh = async () => {
      const entryPointCandidates =
        vscode.workspace.getConfiguration("bevyWgslPreview").get<string[]>("entryPointCandidates", []) ?? [];
      const payload = await prepareBevyShader(shaderUri, entryPointCandidates);
      dependencySet = new Set(payload.dependencies);
      panel.webview.postMessage({
        type: "shaderPayload",
        payload
      });
    };

    panel.webview.onDidReceiveMessage(
      async (message) => {
        if (message?.type === "ready") {
          await refresh();
        }
      },
      undefined,
      context.subscriptions
    );

    const docChangeListener = vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (autoRefresh && dependencySet.has(event.document.uri.fsPath)) {
        await refresh();
      }
    });

    const docListener = vscode.workspace.onDidSaveTextDocument(async (document) => {
      if (autoRefresh && dependencySet.has(document.uri.fsPath)) {
        await refresh();
      }
    });

    panel.onDidDispose(() => {
      docChangeListener.dispose();
      docListener.dispose();
    });
  });

  context.subscriptions.push(command);
}

export function deactivate(): void {}

async function resolveShaderUri(resource?: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (resource && resource.fsPath.endsWith(".wgsl")) {
    return resource;
  }

  const active = vscode.window.activeTextEditor?.document.uri;
  if (active?.fsPath.endsWith(".wgsl")) {
    return active;
  }

  const selected = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    filters: {
      WGSL: ["wgsl"]
    },
    openLabel: "Preview WGSL shader"
  });

  return selected?.[0];
}
